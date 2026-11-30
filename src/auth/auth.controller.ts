import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { LoginRequestBody } from './dto/loginRequestBody.dto';
import { Public } from './decorators/isPublic.decorator';
import { CurrentUser } from './decorators/currentUser.decorator';
import { UserPayload } from './types/UserPayload';
import { ForgotPasswordDto, ResetPasswordDto } from './dto/password-reset.dto';
import { PasswordResetService } from './password-reset.service';

@Controller()
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
    private readonly passwordResetService: PasswordResetService,
  ) {}

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('login')
  login(@Body() loginRequestBody: LoginRequestBody) {
    return this.authService.login(loginRequestBody);
  }

  @Get('me')
  me(@CurrentUser() currentUser: UserPayload) {
    return this.usersService.findOne(currentUser.sub);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('auth/forgot-password')
  forgotPassword(@Body() body: ForgotPasswordDto) {
    return this.passwordResetService.request(body.email);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('auth/reset-password')
  resetPassword(@Body() body: ResetPasswordDto) {
    return this.passwordResetService.reset(body);
  }
}
