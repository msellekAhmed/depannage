import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Equals, IsBoolean, IsEmail, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,128}$/;

export class RegisterDto {
  @ApiProperty() @IsString() @Length(1, 80) firstName: string;
  @ApiProperty() @IsString() @Length(1, 80) lastName: string;
  @ApiProperty({ example: '0612345678' }) @IsString() @MaxLength(20) phone: string;
  @ApiProperty() @IsEmail() email: string;
  @ApiPropertyOptional({ description: 'Ville (le pays est celui choisi dans l’application, en-tête X-Country)' }) @IsOptional() @IsString() @Length(1, 120) city?: string;
  @ApiProperty({ description: '10 caractères min., majuscule, minuscule, chiffre' })
  @Matches(PASSWORD_RULE, { message: 'Mot de passe trop faible (10 caractères, majuscule, minuscule, chiffre)' })
  password: string;
  @ApiProperty() @IsBoolean() @Equals(true, { message: 'L’acceptation des CGU est obligatoire' }) acceptTerms: boolean;
  @ApiProperty() @IsBoolean() @Equals(true, { message: 'L’acceptation de la politique de confidentialité est obligatoire' }) acceptPrivacy: boolean;
}

export class VerifyPhoneDto {
  @ApiProperty() @IsString() phone: string;
  @ApiProperty() @IsString() @Length(6, 6) code: string;
}

export class SendOtpDto {
  @ApiProperty({ description: 'Téléphone (ou adresse e-mail pour le mot de passe oublié)' }) @IsString() @MaxLength(120) phone: string;
}

export class LoginDto {
  @ApiProperty({ description: 'Téléphone ou e-mail' }) @IsString() @MaxLength(120) identifier: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(128) password: string;
  @ApiPropertyOptional({ description: 'Code TOTP (comptes administratifs)' }) @IsOptional() @IsString() @Length(6, 6) mfaCode?: string;
}

export class RefreshDto {
  @ApiProperty() @IsString() refreshToken: string;
}

export class GuestStartDto {
  @ApiProperty() @IsString() @Length(1, 80) firstName: string;
  @ApiProperty() @IsString() @Length(1, 80) lastName: string;
  @ApiProperty() @IsString() phone: string;
  @ApiPropertyOptional({ description: 'Adresse e-mail : reçoit le code de vérification (obligatoire en vérification par e-mail)' }) @IsOptional() @IsEmail({}, { message: 'Adresse e-mail invalide' }) email?: string;
  @ApiProperty() @IsBoolean() @Equals(true) acceptTerms: boolean;
  @ApiProperty() @IsBoolean() @Equals(true) acceptPrivacy: boolean;
}

export class ResetPasswordDto {
  @ApiProperty({ description: 'Téléphone ou adresse e-mail du compte' }) @IsString() @MaxLength(120) phone: string;
  @ApiProperty() @IsString() @Length(6, 6) code: string;
  @ApiProperty() @Matches(PASSWORD_RULE, { message: 'Mot de passe trop faible' }) newPassword: string;
}

export class MfaCodeDto {
  @ApiProperty() @IsString() @Length(6, 6) code: string;
}

export class PushTokenDto {
  @ApiProperty() @IsString() @MaxLength(4096) token: string;
  @ApiProperty({ enum: ['ios', 'android', 'web'] }) @IsString() platform: string;
}
