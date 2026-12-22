import {
  Controller, Get, Post, Body, Patch, Param, Delete, UseGuards, Req, UploadedFile, UseInterceptors, BadRequestException, ForbiddenException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';                    // <-- type-only import
import { UserService } from './user.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { JwtAuthGuard } from '../auth/gaurds/jwt-auth.gaurd';
import { SignupOnboardingDto } from './dto/signup-onboarding.dto';
import { AdminDto } from './dto/create-admin-user.dto';
const IMAGE_TYPES = new Set(['image/jpeg','image/png','image/webp','image/gif']);
const MB = 1024 * 1024;
import { Public } from '../auth/decorators/public.decorator';

@UseGuards(JwtAuthGuard)     // protect controller by default
@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) { }

  @Post()
  create(@Body() dto: CreateUserDto) {
    return this.userService.create(dto);
  }

  @Get()
  findAll() {
    return this.userService.findAll();
  }

  @Patch('me/onboarding')
  async applyOnboarding(@Req() req: any, @Body() dto: SignupOnboardingDto) {
    const userId = req.user?.id ?? req.user?.sub;
    return this.userService.applyOnboarding(userId, dto);
  }

  @Get('me')
  async me(@Req() req: any) {
    const userId = req.user?.id ?? req.user?.sub;
    const user =  await this.userService.findOneById(userId);
    const onboarding_completed = await this.userService.computeOnboardingCompleted(user);
    return { ...user, onboarding_completed };
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.userService.findOneById(id);
  }

  @Patch(':id')
  @UseInterceptors(FileInterceptor('user_avatar', {
    limits: { fileSize: 5 * MB },
    fileFilter: (req, file, cb) => {
      if (!file) return cb(null, true);
      if (!IMAGE_TYPES.has(file.mimetype)) {
        return cb(new BadRequestException('Only jpg/png/webp/gif allowed'), false);
      }
      cb(null, true);
    },
  }))
  async update(
    @Param('id') id: string,
    @Req() req: any,
    @Body() body: any,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const userId = req.user?.id ?? req.user?.sub;
    // (Optional) prevent updating others unless you add admin logic
    if (userId !== id) throw new ForbiddenException('You can only update your own profile');
    return this.userService.update(id, body, file);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.userService.remove(id);
  }

  @Public()
  @Post('admin')
  async createAdminUser(@Body() dto: AdminDto) {
    return this.userService.createAdminUser(dto);
  }
}
