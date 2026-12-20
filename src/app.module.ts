import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter.js';
import { type EnvironmentVariables, validateEnv } from './config/env.validation.js';
import { AcademicYearsModule } from './modules/academic-years/academic-years.module.js';
import { ClassesModule } from './modules/classes/classes.module.js';
import { GradesModule } from './modules/grades/grades.module.js';
import { PeriodsModule } from './modules/periods/periods.module.js';
import { StudentsModule } from './modules/students/students.module.js';
import { SubjectsModule } from './modules/subjects/subjects.module.js';
import { TimetableModule } from './modules/timetable/timetable.module.js';
import { CalendarModule } from './modules/calendar/calendar.module.js';
import { ExamsModule } from './modules/exams/exams.module.js';
import { AttendanceModule } from './modules/attendance/attendance.module.js';
import { FeesModule } from './modules/fees/fees.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { SchoolsModule } from './modules/schools/schools.module.js';
import { TeachersModule } from './modules/teachers/teachers.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnv,
    }),
    // 100 requests per minute per IP by default; sign-in/registration are stricter
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    // Global guard: every route needs a Bearer token unless marked @Public().
    // Must be imported before AuthorizationModule.
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) => ({
        accessToken: {
          key: config.get('JWT_SECRET', { infer: true }),
          ttl: config.get('JWT_ACCESS_TTL', { infer: true }),
        },
        refreshToken: false,
      }),
    }),
    // Global guard: every route must declare @Can(...), @Can.Anyone() or @Public().
    AuthorizationModule.forRoot(),
    PrismaModule,
    HealthModule,
    AuthModule,
    SchoolsModule,
    UsersModule,
    TeachersModule,
    AcademicYearsModule,
    GradesModule,
    SubjectsModule,
    ClassesModule,
    StudentsModule,
    PeriodsModule,
    TimetableModule,
    AttendanceModule,
    CalendarModule,
    ExamsModule,
    FeesModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },
  ],
})
export class AppModule {}
