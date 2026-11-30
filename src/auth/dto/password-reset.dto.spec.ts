import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ForgotPasswordDto, ResetPasswordDto } from './password-reset.dto';

describe('PasswordResetDto', () => {
  const input = { token: 'a'.repeat(64), password: 'Comentários123!', confirmPassword: 'Comentários123!' };

  it.each(['fraca', 'semmaiuscula123!', 'SEMMINUSCULA123!', 'SemNumero!', 'SemEspecial123', 12345678, null])('rejeita senha fora das regras do cadastro: %s', async password => {
    const errors = await validate(plainToInstance(ResetPasswordDto, { ...input, password }));
    expect(errors.some(error => error.property === 'password')).toBe(true);
  });

  it('aceita senha com acentos e exige confirmação e token válido', async () => {
    expect(await validate(plainToInstance(ResetPasswordDto, input))).toEqual([]);
    const errors = await validate(plainToInstance(ResetPasswordDto, { ...input, token: 'inválido', confirmPassword: '' }));
    expect(errors.map(error => error.property)).toEqual(expect.arrayContaining(['token', 'confirmPassword']));
  });

  it('remove espaços externos do e-mail e rejeita e-mail inválido', async () => {
    const dto = plainToInstance(ForgotPasswordDto, { email: ' teste@example.com ' });
    expect(dto.email).toBe('teste@example.com');
    expect(await validate(dto)).toEqual([]);
    expect(await validate(plainToInstance(ForgotPasswordDto, { email: 'inválido' }))).not.toEqual([]);
  });
});
