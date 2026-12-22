import {
    Injectable,
    BadRequestException,
    ConflictException,
    UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from '../user/entities/user.entity';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { Logger } from '@nestjs/common';
import { AuthProvider, UserRole } from '../common/enum';
import { MailerService } from '../mailer/mailer.service';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import * as crypto from 'crypto';

function normalizeEmail(email: string) {
    return (email || '').trim().toLowerCase();
}

@Injectable()
export class AuthService {
    private readonly logger = new Logger(AuthService.name);
    private googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

    constructor(
        @InjectRepository(User) private userRepo: Repository<User>,
        private jwtService: JwtService,
        private mailerService: MailerService,
    ) { }

    private providerHint(provider: AuthProvider) {
        if (provider === AuthProvider.GOOGLE) return 'Continue with Google';
        if (provider === AuthProvider.EMAIL) return 'Log in with your email & password';
        return 'Use your original sign-in method';
    }

    private conflictForExisting(provider: AuthProvider) {
        return new ConflictException({
            code: 'ACCOUNT_EXISTS_WITH_DIFFERENT_CREDENTIAL',
            message:
                provider === AuthProvider.GOOGLE
                    ? 'An account already exists with this email via Google. Please use “Continue with Google.”'
                    : 'An account already exists with this email via Email & Password. Please log in with your password or reset it.',
            hint: this.providerHint(provider),
        });
    }

    async signup(data: { email: string; password: string; first_name: string; last_name: string }) {
        const LOG_TAG = '[Auth:Signup]';
        const email = normalizeEmail(data.email);
        const { password, first_name, last_name } = data;

        this.logger.log(`${LOG_TAG} attempt email=${email}`);
        if (!email || !password || !first_name || !last_name) {
            this.logger.warn(`${LOG_TAG} missing required fields`);
            throw new BadRequestException('Missing required fields');
        }

        const existing = await this.userRepo.findOne({ where: { email } });
        if (existing) {
            this.logger.warn(`${LOG_TAG} conflict existing email=${email} auth_provider=${existing.auth_provider}`);
            const provider = existing.auth_provider;
            throw new ConflictException(
                provider === AuthProvider.GOOGLE
                    ? 'An account already exists with this email. Please use “Continue with Google.”'
                    : 'An account already exists with this email. Please log in with your password or reset it.'
            );
        }

        const hashed = await bcrypt.hash(password, 10);
        const user = this.userRepo.create({
            email,
            password: hashed,
            first_name,
            last_name,
            auth_provider: AuthProvider.EMAIL,
            is_email_verified: false,
            roles: [],              // initialize explicitly if needed
            role_types: {},         // initialize explicitly if needed
            profile_metadata: {},   // initialize explicitly if needed
        });

        try {
            const saved = await this.userRepo.save(user);
            this.logger.log(`${LOG_TAG} user created id=${saved.id} email=${email}`);
            return this.signToken(saved);
        } catch (e: any) {
            this.logger.error(`${LOG_TAG} save failed: ${e?.message} code=${e?.code}`);
            if (e?.code === '23505') {
                throw new ConflictException({
                    code: 'EMAIL_TAKEN',
                    message: 'Email already in use.',
                    hint: 'Try logging in instead.',
                });
            }
            throw e;
        }
    }

    async login(data: { email: string; password: string }) {
        const LOG_TAG = '[Auth:Login]';
        const email = normalizeEmail(data.email);
        const { password } = data;
        this.logger.log(`${LOG_TAG} attempt email=${email}`);
        if (!email || !password) {
            this.logger.warn(`${LOG_TAG} missing email or password`);
            throw new BadRequestException('Missing email or password');
        }

        const user = await this.userRepo
            .createQueryBuilder('user')
            .addSelect('user.password')
            .where('user.email = :email', { email })
            .getOne();

        if (!user || !(await bcrypt.compare(password, user.password))) {
            this.logger.warn(`${LOG_TAG} invalid credentials email=${email}`);
            throw new UnauthorizedException('Invalid email or password');
        }
        this.logger.log(`${LOG_TAG} success id=${user.id} email=${email}`);
        return this.signToken(user);
    }

    async googleAuth(body: { credential?: string }) {
        const LOG_TAG = '[Auth:Google]';
        const idToken = body.credential;
        if (!idToken) {
            this.logger.warn(`${LOG_TAG} missing credential in body`);
            throw new BadRequestException('credential is required');
        }

        this.logger.log(`${LOG_TAG} verifying ID token GOOGLE_CLIENT_ID_set=${!!process.env.GOOGLE_CLIENT_ID}`);
        let payload: any;
        try {
            const ticket = await this.googleClient.verifyIdToken({
                idToken,
                audience: process.env.GOOGLE_CLIENT_ID,
            });
            payload = ticket.getPayload();
            this.logger.log(`${LOG_TAG} token verified email=${payload?.email ?? 'none'}`);
        } catch (err: any) {
            this.logger.error(`${LOG_TAG} verify failed: ${err?.message ?? err}`);
            throw new UnauthorizedException('Invalid Google ID token');
        }

        if (!payload?.email) {
            this.logger.warn(`${LOG_TAG} token payload missing email`);
            throw new UnauthorizedException('Invalid token payload');
        }

        const email = normalizeEmail(payload.email);
        let user = await this.userRepo.findOne({ where: { email } });

        if (user) {
            this.logger.log(`${LOG_TAG} existing user email=${email} auth_provider=${user.auth_provider}`);
            if (user.auth_provider === AuthProvider.EMAIL) {
                this.logger.warn(`${LOG_TAG} conflict: email already registered with password`);
                throw new ConflictException(
                    'This email is already registered. Please log in with your password instead of using Google.'
                );
            }
            // If it’s already a Google account, just sign them in.
            this.logger.log(`${LOG_TAG} signing in existing Google user id=${user.id}`);
            return this.signToken(user);
        }

        this.logger.log(`${LOG_TAG} creating new Google user email=${email}`);
        user = this.userRepo.create({
            email,
            first_name: payload.given_name ?? '',
            last_name: payload.family_name ?? '',
            is_email_verified: true,
            auth_provider: AuthProvider.GOOGLE,
            roles: [],
            role_types: {},
            profile_metadata: {},
        });

        try {
            user = await this.userRepo.save(user);
            this.logger.log(`${LOG_TAG} user created id=${user.id} email=${email}`);
            return this.signToken(user);
        } catch (e: any) {
            this.logger.error(`${LOG_TAG} save failed: ${e?.message} code=${e?.code}`);
            if (e?.code === '23505') {
                throw new ConflictException({
                    code: 'EMAIL_TAKEN',
                    message: 'Email already in use.',
                    hint: 'Use your original sign-in method.',
                });
            }
            throw e;
        }
    }

    private signToken(user: User) {
        const payload = { sub: user.id, email: user.email };
        const expiresIn = process.env.JWT_EXPIRATION || '7d';
        return {
            token: this.jwtService.sign(payload, {
                expiresIn: expiresIn as string | number,
            }),
            user: {
                id: user.id,
                email: user.email,
                first_name: user.first_name,
                last_name: user.last_name,
                auth_provider: user.auth_provider,
            },
        };
    }

    async forgotPassword(dto: ForgotPasswordDto) {
        const email = normalizeEmail(dto.email);
        const user = await this.userRepo.findOne({ where: { email } });

        if (!user) {
            // Generically return success to prevent email enumeration
            return { message: 'If an account exists with this email, a reset link has been sent.' };
        }

        if (user.auth_provider !== AuthProvider.EMAIL) {
            throw new BadRequestException(
                `This account was created via ${user.auth_provider}. Please use your social login.`
            );
        }

        const token = crypto.randomBytes(32).toString('hex');
        user.reset_password_token = token;
        user.reset_password_expires = new Date(Date.now() + 3600000); // 1 hour

        await this.userRepo.save(user);

        const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${token}`;
        await this.mailerService.sendPasswordResetEmail(user.email, resetUrl);

        return { message: 'If an account exists with this email, a reset link has been sent.' };
    }

    async resetPassword(dto: ResetPasswordDto) {
        const user = await this.userRepo
            .createQueryBuilder('user')
            .addSelect(['user.reset_password_token', 'user.reset_password_expires'])
            .where('user.reset_password_token = :token', { token: dto.token })
            .getOne();

        if (!user || !user.reset_password_expires || user.reset_password_expires < new Date()) {
            throw new BadRequestException('Invalid or expired reset token');
        }

        user.password = await bcrypt.hash(dto.newPassword, 10);
        user.reset_password_token = null;
        user.reset_password_expires = null;

        await this.userRepo.save(user);
        return { message: 'Password has been reset successfully.' };
    }

    async changePassword(userId: string, dto: ChangePasswordDto) {
        const user = await this.userRepo
            .createQueryBuilder('user')
            .addSelect('user.password')
            .where('user.id = :userId', { userId })
            .getOne();

        if (!user) throw new UnauthorizedException('User not found');

        const isMatch = await bcrypt.compare(dto.oldPassword, user.password);
        if (!isMatch) throw new BadRequestException('Incorrect current password');

        user.password = await bcrypt.hash(dto.newPassword, 10);
        await this.userRepo.save(user);

        return { message: 'Password has been changed successfully.' };
    }
}
