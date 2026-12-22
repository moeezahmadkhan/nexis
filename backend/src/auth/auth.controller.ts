import { Controller, Post, Body, Logger } from '@nestjs/common';
import { AuthService } from './auth.service';
import { SignupDto } from './dto/signup.dto';
import { LoginDto } from './dto/login.dto';
import { GoogleAuthDto } from './dto/google-auth.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { Public } from './decorators/public.decorator';
import { UseGuards, Req } from '@nestjs/common';
import { JwtAuthGuard } from './gaurds/jwt-auth.gaurd';
import type { Request } from 'express';

const AUTH_LOG_TAG = '[Auth]';

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(private readonly authService: AuthService) { }

  @Post('signup')
  signup(@Body() dto: SignupDto) {
    this.logger.log(`${AUTH_LOG_TAG} [Auth:Signup] request has_email=${!!dto?.email}`);
    return this.authService.signup(dto);
  }

  @Post('login')
  login(@Body() dto: LoginDto) {
    this.logger.log(`${AUTH_LOG_TAG} [Auth:Login] request has_email=${!!dto?.email}`);
    return this.authService.login(dto);
  }

  @Post('google')
  google(@Body() dto: GoogleAuthDto) {
    this.logger.log(`${AUTH_LOG_TAG} [Auth:Google] request credential_present=${!!dto?.credential}`);
    return this.authService.googleAuth(dto);
  }

  @Public()
  @Post('forgot-password')
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    this.logger.log(`${AUTH_LOG_TAG} [Auth:ForgotPassword] request has_email=${!!dto?.email}`);
    return this.authService.forgotPassword(dto);
  }

  @Public()
  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto) {
    this.logger.log(`${AUTH_LOG_TAG} [Auth:ResetPassword] request token_present=${!!dto?.token}`);
    return this.authService.resetPassword(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Post('change-password')
  changePassword(@Req() req: Request, @Body() dto: ChangePasswordDto) {
    const userId = (req as any).user.sub || (req as any).user.id;
    this.logger.log(`${AUTH_LOG_TAG} [Auth:ChangePassword] request userId=${userId}`);
    return this.authService.changePassword(userId, dto);
  }
}
