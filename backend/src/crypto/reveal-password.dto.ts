import { IsNotEmpty, IsString } from 'class-validator';

export class RevealPasswordDto {
  @IsNotEmpty()
  @IsString()
  name: string;
}
