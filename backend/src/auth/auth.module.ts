import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../user/entities/user.entity';
import { JwtStrategy } from './jwt.strategy';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtOptionalAuthGuard } from './gaurds/jwt-optional.gaurd';
import { MailerService } from '../mailer/mailer.service';
import type { SignOptions } from 'jsonwebtoken';

@Module({
  imports: [
    ConfigModule, // required for dynamic JWT config
    TypeOrmModule.forFeature([User]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const expiresIn = config.get<string>('JWT_EXPIRATION') || '7d';
        return {
          secret: config.get<string>('JWT_SECRET'),
          signOptions: {
            expiresIn: expiresIn as SignOptions['expiresIn'],
          },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, JwtOptionalAuthGuard, MailerService],
  exports: [AuthService], // optional, if other modules need AuthService
})
export class AuthModule { }
