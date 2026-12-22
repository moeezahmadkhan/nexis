import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from '../src/user/entities/user.entity';
import { Repository } from 'typeorm';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const userRepo = app.get<Repository<User>>(getRepositoryToken(User));

  const users = await userRepo.find();
  console.log('--- USERS ---');
  users.forEach(u => {
    console.log(`Email: ${u.email} | Roles: ${JSON.stringify(u.roles)}`);
  });

  await app.close();
}

bootstrap().catch(err => {
  console.error(err);
  process.exit(1);
});
