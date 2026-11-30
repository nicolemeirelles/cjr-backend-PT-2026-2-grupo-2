import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { PasswordResetMailService } from './password-reset-mail.service';
import { PasswordResetService } from './password-reset.service';

describe('PasswordResetService', () => {
  const resetRecord = { id: 12, userId: 7 };
  const prisma = {
    user: { findUnique: jest.fn(), update: jest.fn() },
    passwordReset: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  const mail = { settings: jest.fn(), send: jest.fn() };
  const service = new PasswordResetService(
    prisma as unknown as PrismaService,
    mail as unknown as PasswordResetMailService,
  );
  const input = { token: 'a'.repeat(64), password: 'Comentários123!', confirmPassword: 'Comentários123!' };

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((callback: (tx: unknown) => unknown) => callback(prisma));
    prisma.user.findUnique.mockResolvedValue({ id: 7, email: 'teste@example.com' });
    prisma.passwordReset.findFirst.mockResolvedValue(null);
    prisma.passwordReset.create.mockResolvedValue(resetRecord);
    prisma.passwordReset.updateMany.mockResolvedValue({ count: 1 });
    mail.send.mockResolvedValue(undefined);
  });

  it('retorna a mesma mensagem para conta existente e desconhecida sem expor o token', async () => {
    const known = await service.request('teste@example.com');
    prisma.user.findUnique.mockResolvedValue(null);
    expect(await service.request('inexistente@example.com')).toEqual(known);
    expect(Object.keys(known)).toEqual(['message']);
    expect(mail.send).toHaveBeenCalledTimes(1);
  });

  it('envia um token aleatório e persiste somente seu hash com validade de 15 minutos', async () => {
    const start = Date.now();
    await service.request('teste@example.com');
    const token = mail.send.mock.calls[0][1] as string;
    const data = prisma.passwordReset.create.mock.calls[0][0].data;
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(data.code).toBe(createHash('sha256').update(token).digest('hex'));
    expect(data.code).not.toBe(token);
    expect(data.expiresAt.getTime()).toBeGreaterThanOrEqual(start + 15 * 60000);
    expect(data.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 15 * 60000);
    expect(prisma.passwordReset.updateMany).toHaveBeenCalledWith({ where: { userId: 7, used: false }, data: { used: true } });
  });

  it('limita novos envios por conta a um por minuto', async () => {
    prisma.passwordReset.findFirst.mockResolvedValue(resetRecord);
    await service.request('teste@example.com');
    expect(prisma.passwordReset.create).not.toHaveBeenCalled();
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('invalida o token se o envio falhar e informa indisponibilidade', async () => {
    mail.send.mockRejectedValue(new ServiceUnavailableException());
    await expect(service.request('teste@example.com')).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(prisma.passwordReset.update).toHaveBeenCalledWith({ where: { id: 12 }, data: { used: true } });
  });

  it('não cria tokens quando o envio não está configurado', async () => {
    mail.settings.mockImplementation(() => { throw new ServiceUnavailableException(); });
    await expect(service.request('teste@example.com')).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('rejeita senha e confirmação diferentes sem consumir o token', async () => {
    await expect(service.reset({ ...input, confirmPassword: 'OutraSenha123!' })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.passwordReset.findFirst).not.toHaveBeenCalled();
  });

  it('rejeita senhas que excedem o limite de bytes do bcrypt', async () => {
    const password = 'Á'.repeat(40) + 'a1!';
    await expect(service.reset({ ...input, password, confirmPassword: password })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejeita tokens ausentes, expirados ou usados sem alterar a senha', async () => {
    await expect(service.reset(input)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.passwordReset.findFirst).toHaveBeenCalledWith({
      where: { code: createHash('sha256').update(input.token).digest('hex'), used: false, expiresAt: { gt: expect.any(Date) } },
    });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('consome o token uma única vez e grava a senha em hash preservando os acentos', async () => {
    prisma.passwordReset.findFirst.mockResolvedValue(resetRecord);
    await expect(service.reset(input)).resolves.toHaveProperty('message');
    const hash = prisma.user.update.mock.calls[0][0].data.password_hash as string;
    expect(await bcrypt.compare(input.password, hash)).toBe(true);
    expect(await bcrypt.compare('Comentarios123!', hash)).toBe(false);
    expect(prisma.passwordReset.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: 12, used: false, expiresAt: { gt: expect.any(Date) } }, data: { used: true },
    });
    expect(prisma.passwordReset.updateMany).toHaveBeenNthCalledWith(2, { where: { userId: 7, used: false }, data: { used: true } });
  });

  it('rejeita uma tentativa concorrente que já consumiu o token', async () => {
    prisma.passwordReset.findFirst.mockResolvedValue(resetRecord);
    prisma.passwordReset.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.reset(input)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});
