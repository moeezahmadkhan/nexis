
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { User } from '../src/user/entities/user.entity';
import { UserRole } from '../src/common/enum';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const userRepo = app.get<Repository<User>>(getRepositoryToken(User));

  const investor = await userRepo.findOne({
    where: { roles: [UserRole.INVESTOR] as any }, // strict check might fail if roles is array, using Like for Postgres or just find and filter
  });
  
  // Just find *any* investor
  const allUsers = await userRepo.find();
  const foundInvestor = allUsers.find(u => u.roles.includes(UserRole.INVESTOR));
  const foundFounder = allUsers.find(u => u.roles.includes(UserRole.STARTUP));

  console.log('--- TEST USERS ---');
  if (foundInvestor) {
    console.log(`INVESTOR: ${foundInvestor.email}`);
  } else {
    console.log('INVESTOR: Not found');
  }

  if (foundFounder) {
    console.log(`FOUNDER: ${foundFounder.email}`);
  } else {
    console.log('FOUNDER: Not found');
  }
  console.log('------------------');

  await app.close();
}

bootstrap();
