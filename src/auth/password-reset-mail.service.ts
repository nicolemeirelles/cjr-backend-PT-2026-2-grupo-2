import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class PasswordResetMailService {
  constructor(private readonly config: ConfigService) {}

  settings() {
    const apiKey = this.config.get<string>('RESEND_API_KEY');
    const from = this.config.get<string>('MAIL_FROM');
    const frontend = this.config.get<string>('FRONTEND_URL');
    try {
      const url = new URL(frontend ?? '');
      if (!apiKey || !from || !['http:', 'https:'].includes(url.protocol) ||
        url.username || url.password ||
        (this.config.get<string>('NODE_ENV') === 'production' && url.protocol !== 'https:')) {
        throw new Error();
      }
      return { apiKey, from, origin: url.origin };
    } catch {
      throw new ServiceUnavailableException('A recuperação de senha está indisponível. Tente novamente mais tarde.');
    }
  }

  async send(email: string, token: string) {
    const { apiKey, from, origin } = this.settings();
    const link = new URL('/redefinir-senha', origin);
    link.hash = new URLSearchParams({ token }).toString();
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from,
          to: [email],
          subject: 'Redefina sua senha no Stock.io',
          text: `Recebemos uma solicitação para redefinir sua senha no Stock.io.\n\nAcesse o link abaixo para escolher uma nova senha:\n${link.toString()}\n\nO link é válido por 15 minutos e pode ser usado uma única vez. Se você não fez esta solicitação, ignore este e-mail. Sua senha continuará a mesma.`,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error();
    } catch {
      throw new ServiceUnavailableException('Não foi possível enviar o e-mail de recuperação. Tente novamente mais tarde.');
    }
  }
}
