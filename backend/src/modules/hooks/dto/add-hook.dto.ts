import {
  IsBoolean,
  IsDefined,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum HttpMethods {
  POST = 'POST',
  PUT = 'PUT',
  PATCH = 'PATCH',
  GET = 'GET',
  HEAD = 'HEAD',
  DELETE = 'DELETE',
  CONNECT = 'CONNECT',
  OPTIONS = 'OPTIONS',
  TRACE = 'TRACE',
}
export class AddHookDto {
  @IsString()
  _id: string;

  @IsString()
  url: string;

  @IsString()
  template: string;

  @IsString()
  @IsEnum(HttpMethods)
  method: string;

  @IsDefined()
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
