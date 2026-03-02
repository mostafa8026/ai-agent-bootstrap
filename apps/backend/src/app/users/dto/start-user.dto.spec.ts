import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { StartUserDto } from './start-user.dto';

describe('StartUserDto', () => {
  it('accepts valid payload', async () => {
    const dto = plainToInstance(StartUserDto, {
      telegramId: 12345,
      username: 'john',
      firstName: 'John',
      lastName: 'Doe',
      languageCode: 'en',
      donationCurrency: 'toman',
    });

    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('requires telegramId', async () => {
    const dto = plainToInstance(StartUserDto, {
      username: 'john',
    });

    const errors = await validate(dto);
    expect(errors.some((error) => error.property === 'telegramId')).toBe(true);
  });
});
