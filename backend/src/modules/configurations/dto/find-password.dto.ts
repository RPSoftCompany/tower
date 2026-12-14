import { ApiProperty } from '@nestjs/swagger';
import { IsOptional } from 'class-validator';

/**
 * A password to find: in the body, never in the URL. Checked by the service,
 * so that the handler always runs and the audit records only the scope.
 */
export class FindPasswordDto {
  @ApiProperty({ description: 'The exact password to find' })
  @IsOptional()
  password: string;

  @ApiProperty({
    required: false,
    description:
      'The first bases of a path, `{ "Region": "EU", "Environment": null }`, null for an empty value: only definitions at the path or below it',
  })
  @IsOptional()
  scope?: Record<string, string | null>;
}
