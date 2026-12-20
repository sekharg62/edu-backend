import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthProvider } from './jwt-auth.provider.js';
import { FinancePolicy, TeachingStaffPolicy } from './role.policies.js';
import { SchoolAdminPolicy } from './school-admin.policy.js';

@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthProvider, SchoolAdminPolicy, FinancePolicy, TeachingStaffPolicy],
  exports: [AuthService],
})
export class AuthModule {}
