
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';

import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from '../src/user/entities/user.entity';
import { UserRole } from '../src/common/enum';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const userRepo = app.get<Repository<User>>(getRepositoryToken(User));

  // 1. Find or Create Investor
  let investor = await userRepo.findOne({ where: { email: 'test@investor.com' } });
  if (!investor) {
      investor = userRepo.create({
          email: 'test@investor.com',
          first_name: 'Test',
          last_name: 'Investor',
          roles: [UserRole.INVESTOR],
          is_email_verified: true,
      });
  } else {
      // Ensure role if missing
      if (!investor.roles.includes(UserRole.INVESTOR)) {
          investor.roles.push(UserRole.INVESTOR);
      }
      investor.is_email_verified = true;
  }
  investor.password = await bcrypt.hash('password123', 10);
  await userRepo.save(investor);
  console.log(`Updated Investor: ${investor.email} / password123`);


  // 2. Find or Create Founder
  let founder = await userRepo.findOne({ where: { email: 'test@founder.com' } });
  if (!founder) {
      founder = userRepo.create({
          email: 'test@founder.com',
          first_name: 'Test',
          last_name: 'Founder',
          roles: [UserRole.STARTUP],
          is_email_verified: true,
      });
  } else {
       if (!founder.roles.includes(UserRole.STARTUP)) {
          founder.roles.push(UserRole.STARTUP);
      }
      founder.is_email_verified = true;
  }
  founder.password = await bcrypt.hash('password123', 10);
  await userRepo.save(founder);
  console.log(`Updated Founder: ${founder.email} / password123`);

  await app.close();
}

bootstrap();
