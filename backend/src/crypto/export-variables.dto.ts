import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class ExportVariablesDto {
  @ApiProperty({ enum: ['included'] })
  @IsIn(['included'])
  passwords: 'included';
}
