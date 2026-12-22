import { Injectable, NotFoundException, BadRequestException, Logger, ConflictException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere, DeepPartial } from 'typeorm';
import { Storage } from '@google-cloud/storage';
import { User } from './entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserRole } from '../common/enum';
import { extname } from 'path';
import { randomUUID } from 'crypto';
import { AdminDto } from './dto/create-admin-user.dto';
import { SignupOnboardingDto } from './dto/signup-onboarding.dto';
import { AuthProvider } from '../common/enum';
import * as bcrypt from 'bcryptjs';


@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);
  private storage: Storage;                      // <-- not readonly; we init in ctor
  private readonly gcsBucket = process.env.BUCKET_NAME || '';
  private readonly gcsPrefix = (process.env.FILE_STORAGE_PREFIX || 'avatars').replace(/^\/+|\/+$/g, '');

  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {
    // Keyless: pick up Cloud Run’s service account automatically
    this.storage = new Storage();                // <-- no creds here
  }

  // remove password from any shape (single or array) in a typesafe-ish way
  private stripPassword<T extends { password?: any }>(u: T): Omit<T, 'password'> {
    const { password, ...rest } = u;
    return rest as Omit<T, 'password'>;
  }

  async create(dto: CreateUserDto): Promise<User> {
    // IMPORTANT: use DeepPartial<User> to select the single-entity overload
    const user = this.userRepo.create(dto as DeepPartial<User>);
    await this.userRepo.save(user);
    return this.stripPassword(user) as unknown as User;
  }

  async findAll(): Promise<User[]> {
    const users = await this.userRepo.find();
    return users.map(u => this.stripPassword(u)) as unknown as User[];
  }

  async findOneById(id: string): Promise<User> {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    return this.stripPassword(user) as unknown as User;
  }

  async findOne(where: FindOptionsWhere<User>): Promise<User | null> {
    const user = await this.userRepo.findOne({ where });
    return user ? (this.stripPassword(user) as unknown as User) : null;
  }

  async createAdminUser(dto: AdminDto): Promise<User> {
    const expected = process.env.ADMIN_BOOTSTRAP_SECRET?.trim();
    console.log("Expected: ",expected);
    console.log("Provided",dto.secret);
    if (!expected) {
      this.logger.error('ADMIN_BOOTSTRAP_SECRET is not configured');
      throw new ForbiddenException('Admin bootstrap disabled');
    }
    if ((dto.secret ?? '').trim() !== expected) {
      this.logger.warn('Invalid admin bootstrap secret provided');
      throw new ForbiddenException('Invalid secret');
    }

    if (!dto.email) {
      throw new BadRequestException('Email is required');
    }

    // normalize email
    const email = String(dto.email).trim().toLowerCase();

    const provider = dto.auth_provider ?? AuthProvider.EMAIL;

    // hash password for email provider
    let hashedPassword: string | null = null;
    if (provider === AuthProvider.EMAIL) {
      if (!dto.password) {
        throw new BadRequestException('Password is required for EMAIL provider');
      }
      hashedPassword = await bcrypt.hash(dto.password, 10);
    }

    const user = this.userRepo.create({
      email,
      first_name: dto.first_name ?? '',
      last_name: dto.last_name ?? '',
      password: hashedPassword,                            // <-- hashed
      is_email_verified: provider === AuthProvider.EMAIL ? false : true,
      auth_provider: provider,
      roles: [UserRole.ADMIN],
      role_types: {},
      profile_metadata: {},
    } as DeepPartial<User>);

    try {
      await this.userRepo.save(user);
    } catch (err: any) {
      if (/(unique|duplicate|constraint)/i.test(String(err?.message))) {
        throw new ConflictException('Email already exists');
      }
      throw err;
    }

    this.logger.log(`Created new ADMIN user ${email}`);
    return this.stripPassword(user) as unknown as User;
  }

  async update(
    id: string,
    rawBody: any,
    file?: Express.Multer.File,
  ): Promise<User> {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('User not found');

    const body = this.normalizeIncomingBody(rawBody);

    // Merge basic fields (keep falsy-safe defaults if you prefer)
    if ('first_name' in body) user.first_name = body.first_name ?? '';
    if ('last_name' in body) user.last_name = body.last_name ?? '';
    if ('user_linkedin' in body) user.user_linkedin = body.user_linkedin ?? '';
    if ('user_bio' in body) user.user_bio = body.user_bio ?? '';
    if ('organization_name' in body) user.organization_name = body.organization_name ?? '';
    if ('organization_linkedin' in body) user.organization_linkedin = body.organization_linkedin ?? '';
    if ('organization_website' in body) user.organization_website = body.organization_website ?? '';

    // roles / role_types may come stringified
    if (Array.isArray(body.roles)) user.roles = body.roles as any;
    if (body.role_types && typeof body.role_types === 'object') {
      user.role_types = { ...(user.role_types || {}), ...body.role_types };
    }

    // profile metadata (merge)
    if (body.profile_metadata && typeof body.profile_metadata === 'object') {
      user.profile_metadata = { ...(user.profile_metadata || {}), ...body.profile_metadata };
    }

    // Optional: explicit avatar removal flag
    if (body.remove_avatar === true) {
      user.user_avatar = null as any;
    }

    // Handle avatar upload if present
    if (file) {
      if (!this.gcsBucket) {
        throw new BadRequestException('Bucket not configured (BUCKET_NAME)');
      }
      const { publicUrl } = await this.persistAvatarToGcs(user.id, file);
      user.user_avatar = publicUrl as any;
    }

    await this.userRepo.save(user);
    return this.stripPassword(user) as unknown as User;
  }

  async remove(id: string): Promise<{ deleted: boolean }> {
    await this.userRepo.delete({ id });
    return { deleted: true };
  }

  async applyOnboarding(userId: string, dto: SignupOnboardingDto): Promise<User> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    // Identity & profile
    if (dto.first_name !== undefined) user.first_name = dto.first_name;
    if (dto.last_name !== undefined) user.last_name = dto.last_name;
    if (dto.user_linkedin !== undefined) user.user_linkedin = dto.user_linkedin;

    // Organization
    if (dto.organization_name !== undefined) user.organization_name = dto.organization_name;
    if (dto.organization_linkedin !== undefined) user.organization_linkedin = dto.organization_linkedin;
    if (dto.organization_website !== undefined) user.organization_website = dto.organization_website;

    // Roles
    if (dto.roles?.length) {
      user.roles = dto.roles as any;
    }
    if (dto.role_types) {
      user.role_types = { ...(user.role_types || {}), ...dto.role_types };
    }

    // If the user is a founder (either in dto or already stored), enforce startup/founder
    const proposedStartupTypes = dto.role_types?.startup ?? user.role_types?.startup ?? [];
    const isFounder = proposedStartupTypes.includes('founder');

    if (isFounder) {
      const roleSet = new Set([...(user.roles || [])]);
      roleSet.add(UserRole.STARTUP);
      user.roles = Array.from(roleSet) as any;
      user.role_types = { ...(user.role_types || {}), startup: ['founder'] };
    }

    // Metadata & flags
    if (dto.profile_metadata) {
      user.profile_metadata = { ...(user.profile_metadata || {}), ...dto.profile_metadata };
    }
    if (dto.is_fundraising_next_round !== undefined) {
      user.is_fundraising_next_round = dto.is_fundraising_next_round;
    }

    await this.userRepo.save(user);
    return user; // password is not selected by default (select:false)
  }

  // ----- helpers -----

  private normalizeIncomingBody(body: any) {
    // When using multipart, complex fields arrive as strings; parse safely.
    const parseMaybe = (v: any) => {
      if (typeof v !== 'string') return v;
      try { return JSON.parse(v); } catch { return v; }
    };

    const normalized: any = { ...body };
    if ('roles' in normalized) normalized.roles = parseMaybe(normalized.roles);
    if ('role_types' in normalized) normalized.role_types = parseMaybe(normalized.role_types);
    if ('profile_metadata' in normalized) normalized.profile_metadata = parseMaybe(normalized.profile_metadata);

    // Optional boolean flags may arrive as "true"/"false"
    if ('remove_avatar' in normalized) {
      const v = normalized.remove_avatar;
      normalized.remove_avatar = v === true || v === 'true';
    }

    return normalized;
  }

  private mimeExt(mime: string) {
    if (mime === 'image/jpeg') return 'jpg';
    if (mime === 'image/png') return 'png';
    if (mime === 'image/webp') return 'webp';
    if (mime === 'image/gif') return 'gif';
    // fallback – try to keep original
    return 'bin';
  }

  private async persistAvatarToGcs(
    userId: string,
    file: Express.Multer.File,
  ): Promise<{ publicUrl: string; size: number }> {
    const ext = this.mimeExt(file.mimetype);
    const objectName = `${this.gcsPrefix}/${userId}/${randomUUID()}.${ext}`;
    const bucket = this.storage.bucket(this.gcsBucket);
    const gcsFile = bucket.file(objectName);

    await gcsFile.save(file.buffer, {
      resumable: false,
      contentType: file.mimetype,
      metadata: { cacheControl: 'public, max-age=31536000, immutable' },
    });

    const publicUrl = `https://storage.googleapis.com/${this.gcsBucket}/${objectName}`;
    return { publicUrl, size: file.size };
  }

  public computeOnboardingCompleted(user: User): boolean {
    const roles = Array.isArray(user.roles) ? user.roles : [];
    if (roles.length === 0) return false; // No roles means onboarding incomplete

    const types = (role: string) => new Set<string>((user.role_types as any)?.[role] ?? []);

    const isStartup = roles.includes(UserRole.STARTUP);
    const isFounder = types(UserRole.STARTUP).has('founder');
    const isInvestor = roles.includes(UserRole.INVESTOR);
    const isConnector = roles.includes(UserRole.CONNECTOR);

    // Common profile fields
    const hasProfileLinkedIn = !!user.user_linkedin;

    // Org fields
    const hasOrgName = !!user.organization_name;
    const hasOrgLinkedIn = !!user.organization_linkedin;
    const hasOrgWebsite = !!user.organization_website;
    const hasIsFundraisingForNextRound = typeof user.is_fundraising_next_round === 'boolean';

    // Founder requirements
    const founderOk = !isFounder ? true : (
      hasProfileLinkedIn &&
      hasOrgName &&
      hasOrgLinkedIn &&
      hasOrgWebsite &&
      hasIsFundraisingForNextRound
    );

    // Connector requirements (same org requirements but no fundraising flag)
    const connectorOk = !isConnector ? true : (
      hasProfileLinkedIn &&
      hasOrgName &&
      hasOrgLinkedIn &&
      hasOrgWebsite
    );

    // Investor requirements
    const investorOk = !isInvestor ? true : (
      hasProfileLinkedIn
    );

    // All applicable buckets must be true.
    return founderOk && connectorOk && investorOk;
  }

}
