import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PasswordResetMailService } from './password-reset-mail.service';

describe('PasswordResetMailService', () => {
  let settings: Record<string, string>;
  let service: PasswordResetMailService;

  beforeEach(() => {
    settings = { RESEND_API_KEY: 'test-key', MAIL_FROM: 'Stock.io <contato@example.com>', FRONTEND_URL: 'https://stock.example.com' };
    service = new PasswordResetMailService({ get: (key: string) => settings[key] } as ConfigService);
  });

  afterEach(() => jest.restoreAllMocks());

  it('envia o link com token no fragmento e origem configurada no servidor', async () => {
    const send = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    await service.send('teste@example.com', 'a'.repeat(64));
    expect(send).toHaveBeenCalledWith('https://api.resend.com/emails', expect.any(Object));
    const body = JSON.parse(send.mock.calls[0][1]?.body as string);
    expect(body.to).toEqual(['teste@example.com']);
    expect(body.text).toContain(`https://stock.example.com/redefinir-senha#token=${'a'.repeat(64)}`);
    expect(body.text).toContain('15 minutos');
  });

  it('recusa configuração ausente e HTTP em produção', () => {
    settings.RESEND_API_KEY = '';
    expect(() => service.settings()).toThrow(ServiceUnavailableException);
    settings.RESEND_API_KEY = 'test-key';
    settings.NODE_ENV = 'production';
    settings.FRONTEND_URL = 'http://stock.example.com';
    expect(() => service.settings()).toThrow(ServiceUnavailableException);
  });

  it('trata rejeição do provedor sem expor a resposta ou as credenciais', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('private provider error', { status: 403 }));
    await expect(service.send('teste@example.com', 'a'.repeat(64))).rejects.toThrow('Não foi possível enviar o e-mail');
  });
});
