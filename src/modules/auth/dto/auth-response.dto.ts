import { ApiProperty } from '@nestjs/swagger';
import { UserDto } from '../../users/dto/user.dto.js';

export class AccessTokenDto {
  @ApiProperty({ description: 'JWT to send as `Authorization: Bearer <token>`' })
  accessToken: string;

  @ApiProperty({ example: 'Bearer' })
  tokenType: 'Bearer';

  @ApiProperty({ description: 'Seconds until the token expires', example: 86400 })
  expiresIn: number;
}

export class LoginResponseDto extends AccessTokenDto {
  @ApiProperty({ type: () => UserDto })
  user: UserDto;
}
