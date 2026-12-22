import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from '../src/user/entities/user.entity';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const userRepo = app.get<Repository<User>>(getRepositoryToken(User));

  const email = process.argv[2] ?? 'test@founder.com';
  const password = process.argv[3] ?? '12345678';
  const hashed = await bcrypt.hash(password, 10);

  const user = await userRepo.findOne({ where: { email } });
  if (user) {
    user.password = hashed;
    await userRepo.save(user);
    console.log(`Password for ${email} set to ${password}`);
  } else {
    console.error(`User ${email} not found`);
  }

  await app.close();
}

bootstrap().catch(err => {
  console.error(err);
  process.exit(1);
});
