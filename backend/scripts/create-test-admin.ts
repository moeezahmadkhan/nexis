import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from '../src/user/entities/user.entity';
import { UserRole, AuthProvider } from '../src/common/enum';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const userRepo = app.get<Repository<User>>(getRepositoryToken(User));

  const email = 'test@admin.com';
  const rawPassword = '12345678';
  const hashedPassword = await bcrypt.hash(rawPassword, 10);

  let user = await userRepo.findOne({ where: { email } });

  if (user) {
    console.log('Updating existing admin user...');
    user.password = hashedPassword;
    if (!user.roles.includes(UserRole.ADMIN)) {
        // user.roles is an array, ensure we don't duplicate if it's already there (though includes check handles it)
        // Re-assigning to be safe with TypeORM array detection
        user.roles = [...user.roles, UserRole.ADMIN];
    }
  } else {
    console.log('Creating new admin user...');
    user = userRepo.create({
      email,
      first_name: 'Test',
      last_name: 'Admin',
      password: hashedPassword,
      roles: [UserRole.ADMIN],
      auth_provider: AuthProvider.EMAIL,
      is_email_verified: true,
      role_types: {},
      profile_metadata: {},
    });
  }

  await userRepo.save(user);
  console.log(`Admin user ${email} ready with ID: ${user.id}`);

  await app.close();
}

bootstrap().catch(err => {
  console.error(err);
  process.exit(1);
});
