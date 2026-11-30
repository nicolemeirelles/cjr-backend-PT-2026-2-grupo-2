import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { PasswordResetMailService } from './password-reset-mail.service';
import { ResetPasswordDto } from './dto/password-reset.dto';

const requestMessage = 'Se houver uma conta com esse e-mail, você receberá um link para redefinir sua senha. Confira também a pasta de spam.';
const invalidLink = 'Link de recuperação inválido ou expirado. Solicite um novo link.';

@Injectable()
export class PasswordResetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: PasswordResetMailService,
  ) {}

  async request(email: string) {
    this.mail.settings();
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, email: true } });
    if (!user) return { message: requestMessage };

    const token = randomBytes(32).toString('hex');
    const code = createHash('sha256').update(token).digest('hex');
    const reset = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
      const recent = await tx.passwordReset.findFirst({
        where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 60000) } },
      });
      if (recent) return null;
      await tx.passwordReset.updateMany({ where: { userId: user.id, used: false }, data: { used: true } });
      return tx.passwordReset.create({
        data: { userId: user.id, code, expiresAt: new Date(Date.now() + 15 * 60000) },
      });
    });

    if (reset) {
      try {
        await this.mail.send(user.email, token);
      } catch (error) {
        await this.prisma.passwordReset.update({ where: { id: reset.id }, data: { used: true } });
        throw error;
      }
    }
    return { message: requestMessage };
  }

  async reset({ token, password, confirmPassword }: ResetPasswordDto) {
    if (password !== confirmPassword) throw new BadRequestException('As senhas não coincidem.');
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new BadRequestException('A senha deve ter no máximo 72 bytes. Caracteres acentuados podem ocupar mais de um byte.');
    }

    const code = createHash('sha256').update(token).digest('hex');
    const reset = await this.prisma.passwordReset.findFirst({
      where: { code, used: false, expiresAt: { gt: new Date() } },
    });
    if (!reset) throw new BadRequestException(invalidLink);
    const passwordHash = await bcrypt.hash(password, 10);

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${reset.userId} FOR UPDATE`;
      const consumed = await tx.passwordReset.updateMany({
        where: { id: reset.id, used: false, expiresAt: { gt: new Date() } },
        data: { used: true },
      });
      if (consumed.count !== 1) throw new BadRequestException(invalidLink);
      await tx.user.update({ where: { id: reset.userId }, data: { password_hash: passwordHash } });
      await tx.passwordReset.updateMany({ where: { userId: reset.userId, used: false }, data: { used: true } });
    });
    return { message: 'Senha alterada com sucesso. Entre com sua nova senha.' };
  }
}
