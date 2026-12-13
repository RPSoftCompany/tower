import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { HttpMethods } from './add-hook.dto';
import { Type } from 'class-transformer';

export class UpdateHookDto {
  @IsString()
  _id: string;

  @IsString()
  url: string;

  @IsString()
  template: string;

  @IsString()
  @IsEnum(HttpMethods)
  method: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => HookObjectHeader)
  headers: HookObjectHeader[];

  // nonSensitive (default): variables of sensitive types are left out
  @IsOptional()
  @IsIn(['nonSensitive', 'all'])
  payload?: 'nonSensitive' | 'all';
}

class HookObjectHeader {
  @IsString()
  name: string;

  // Left out: a sensitive header keeps its saved value
  @IsOptional()
  @IsString()
  value?: string;

  @IsOptional()
  @IsBoolean()
  sensitive?: boolean;
}
