import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from '../src/user/entities/user.entity';
import { UserRole, AuthProvider, StartupRoleType, InvestorRoleType } from '../src/common/enum';
import { Repository, Not, In } from 'typeorm';
import * as bcrypt from 'bcryptjs';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const userRepo = app.get<Repository<User>>(getRepositoryToken(User));

  const targetUsers = [
    {
      email: 'test@admin.com',
      roles: [UserRole.ADMIN],
      role_types: {},
      first: 'Test',
      last: 'Admin'
    },
    {
      email: 'test@founder.com',
      roles: [UserRole.STARTUP],
      role_types: { [UserRole.STARTUP]: [StartupRoleType.FOUNDER] },
      first: 'Test',
      last: 'Founder'
    },
    {
      email: 'test@investor.com',
      roles: [UserRole.INVESTOR],
      role_types: { [UserRole.INVESTOR]: [InvestorRoleType.ANGEL] }, // Defaulting to Angel
      first: 'Test',
      last: 'Investor'
    }
  ];

  const targetEmails = targetUsers.map(u => u.email);
  const commonPassword = await bcrypt.hash('12345678', 10);

  // 1. Delete everyone else
  console.log('--- Cleaning up users ---');
  const otherUsers = await userRepo.find({
    where: {
        email: Not(In(targetEmails))
    }
  });

  for (const u of otherUsers) {
    console.log(`Deleting user: ${u.email} (${u.id})`);
    // Depending on cascade settings, this might need more robust deletion related to startups/deals
    // But assuming cascade is set up or we accept partial failure for now.
    // Ideally we deleting relations first if strict constraints exist.
    await userRepo.remove(u).catch(e => console.error(`Failed to delete ${u.email}: ${e.message}`));
  }

  // 2. Upsert Targets
  console.log('--- Provisioning Target Users ---');
  for (const target of targetUsers) {
    let user = await userRepo.findOne({ where: { email: target.email } });

    if (!user) {
        console.log(`Creating ${target.email}...`);
        user = userRepo.create({
            email: target.email,
            password: commonPassword,
            first_name: target.first,
            last_name: target.last,
            roles: target.roles,
            role_types: target.role_types,
            auth_provider: AuthProvider.EMAIL,
            is_email_verified: true,
            profile_metadata: {},
        });
    } else {
        console.log(`Updating ${target.email}...`);
        user.password = commonPassword;
        user.roles = target.roles;
        user.role_types = target.role_types;
        user.is_email_verified = true;
    }
    
    await userRepo.save(user);
    console.log(`Saved ${target.email} | Roles: ${JSON.stringify(user.roles)}`);
  }

  console.log('--- Cleanup Complete ---');
  await app.close();
}

bootstrap().catch(err => {
  console.error(err);
  process.exit(1);
});
