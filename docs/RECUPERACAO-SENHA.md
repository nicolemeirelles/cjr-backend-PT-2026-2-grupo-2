# Recuperação de senha

Atende RF14, RF15, US08 e US09. O frontend solicita um link por e-mail e permite definir uma nova senha sem sessão ativa.

Configure no ambiente do backend:

| Variável | Valor |
| --- | --- |
| `FRONTEND_URL` | Origem do frontend; HTTPS em produção |
| `RESEND_API_KEY` | Chave do serviço de envio |
| `MAIL_FROM` | Remetente autorizado no serviço, como `Stock.io <acesso@seu-dominio.com>` |
| `MAIL_PROVIDER` | `resend` (padrão) ou `brevo` |
| `BREVO_API_KEY` | Chave da Brevo quando `MAIL_PROVIDER=brevo` |

O remetente precisa pertencer a um domínio verificado no Resend. A chave fica somente no backend. Sem essas configurações a API retorna 503, sem afirmar que enviou um e-mail. Referência: [envio de e-mails](https://resend.com/docs/api-reference/emails/send-email).

Para usar Brevo, configure `MAIL_PROVIDER=brevo`, `BREVO_API_KEY` e `MAIL_FROM` com um remetente validado na conta. A Brevo oferece substituição do domínio de envio para endereços gratuitos ou domínios não autenticados; essa opção permite iniciar sem comprar domínio, com as limitações do provedor. O endereço exibido ao destinatário pode ser substituído pelo domínio da Brevo. Referências: [API transacional](https://developers.brevo.com/reference/send-transac-email) e [autenticação do remetente](https://help.brevo.com/hc/pt/articles/16045394674066-Solu%C3%A7%C3%A3o-de-problemas-Autentica%C3%A7%C3%A3o-de-dom%C3%ADnio).

`POST /auth/forgot-password` recebe `{ "email": "pessoa@example.com" }`. A resposta de sucesso é igual para contas existentes, desconhecidas e solicitações repetidas em menos de um minuto. O limite de reenvio por conta é persistido no PostgreSQL. Instalações públicas também devem aplicar limite de requisições por IP no proxy de entrada.

`POST /auth/reset-password` recebe `token`, `password` e `confirmPassword`. A senha segue as mesmas regras do cadastro: pelo menos oito caracteres, maiúscula, minúscula, número e caractere especial. O limite é de 72 bytes por causa do bcrypt. Acentos e espaços são preservados.

O token tem 32 bytes aleatórios, expira em 15 minutos e é armazenado apenas como SHA-256 no campo `PasswordReset.code`. O link usa o fragmento `#token=...`, que não é enviado na URL HTTP ao servidor. O token não é devolvido na resposta da API nem registrado em logs. Um novo envio invalida links anteriores. O consumo do token e a alteração da senha ocorrem na mesma transação, com bloqueio por usuário para impedir reutilização concorrente.

O fluxo exige novo login após a troca. JWTs previamente emitidos continuam sujeitos ao prazo de expiração existente; este projeto ainda não oferece revogação global de sessões.

Validação: `npm test -- --runInBand` e `npm run build`. Os testes de envio interceptam a chamada HTTP; não enviam e-mails reais.
