import { ConnectionsService } from './connections.service';
import { Repository } from 'typeorm';

describe('ConnectionsService.getHasUnreadMessages', () => {
  function makeQueryBuilderMock(rawResult: { exists: boolean | string | null } | null) {
    const qb: any = {
      select: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      getRawOne: jest.fn().mockResolvedValue(rawResult),
    };
    return qb;
  }

  function makeService(messageQb: any, requestQb: any) {
    const messageRepo = {
      createQueryBuilder: jest.fn().mockReturnValue(messageQb),
    } as unknown as Repository<any>;
    const requestRepo = {
      createQueryBuilder: jest.fn().mockReturnValue(requestQb),
    } as unknown as Repository<any>;
    return new ConnectionsService(
      requestRepo,      // index 0
      undefined as any, // connectionRepo
      undefined as any, // dealRepo
      undefined as any, // userRepo
      undefined as any, // scoreRepo
      messageRepo,      // index 5
      undefined as any, // referrerRepo
      undefined as any, // mailer
    );
  }

  test('returns true when an unread inbound message exists', async () => {
    const messageQb = makeQueryBuilderMock({ exists: true });
    const requestQb = makeQueryBuilderMock(null);
    const service = makeService(messageQb, requestQb);

    const result = await service.getHasUnreadMessages('user-1');

    expect(result).toEqual({ has_unread: true });
    expect(messageQb.getRawOne).toHaveBeenCalledTimes(1);
    expect(requestQb.getRawOne).toHaveBeenCalledTimes(1);
  });

  test('returns true when only a pending incoming request exists', async () => {
    const messageQb = makeQueryBuilderMock(null);
    const requestQb = makeQueryBuilderMock({ exists: true });
    const service = makeService(messageQb, requestQb);

    const result = await service.getHasUnreadMessages('user-1');

    expect(result).toEqual({ has_unread: true });
    expect(messageQb.getRawOne).toHaveBeenCalledTimes(1);
    expect(requestQb.getRawOne).toHaveBeenCalledTimes(1);
  });

  test('returns false when neither subquery yields a row', async () => {
    const messageQb = makeQueryBuilderMock(null);
    const requestQb = makeQueryBuilderMock(null);
    const service = makeService(messageQb, requestQb);

    const result = await service.getHasUnreadMessages('user-1');

    expect(result).toEqual({ has_unread: false });
  });

  test('coerces null/undefined raw results to false', async () => {
    const messageQb = makeQueryBuilderMock({ exists: null });
    const requestQb = makeQueryBuilderMock({ exists: null });
    const service = makeService(messageQb, requestQb);

    const result = await service.getHasUnreadMessages('user-1');

    expect(result).toEqual({ has_unread: false });
  });
});
