import { SetMetadata } from '@nestjs/common';

export const ALLOW_QUERY_ACCESS_TOKEN_KEY = 'allowQueryAccessToken';

export const AllowQueryAccessToken = () =>
  SetMetadata(ALLOW_QUERY_ACCESS_TOKEN_KEY, true);
