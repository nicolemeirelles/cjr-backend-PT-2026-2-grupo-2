import { Transform } from 'class-transformer';
import { IsEmail, IsString, Matches, MaxLength } from 'class-validator';
import { PickType } from '@nestjs/mapped-types';
import { CreateUserDto } from '../../users/users.dto';

export class ForgotPasswordDto {
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254)
  email: string;
}

export class ResetPasswordDto extends PickType(CreateUserDto, ['password', 'confirmPassword'] as const) {
  @IsString()
  @Matches(/^[a-f0-9]{64}$/, { message: 'Link de recuperação inválido ou expirado.' })
  token: string;
}
