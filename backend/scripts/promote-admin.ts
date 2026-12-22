import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from '../src/user/entities/user.entity';
import { Repository } from 'typeorm';
import { UserRole } from '../src/common/enum';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const userRepo = app.get<Repository<User>>(getRepositoryToken(User));

  const email = 'test@founder.com';
  const user = await userRepo.findOne({ where: { email } });
  if (user) {
    user.roles = [...user.roles, UserRole.ADMIN] as any;
    await userRepo.save(user);
    console.log(`User ${email} promoted to ADMIN`);
  } else {
    console.error(`User ${email} not found`);
  }

  await app.close();
}

bootstrap().catch(err => {
  console.error(err);
  process.exit(1);
});
