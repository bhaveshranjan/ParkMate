import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { AuthenticatedUser, UserRole } from '../auth/auth.types.js';
import { ReplaceAvailabilityDto } from './dto/replace-availability.dto.js';

@Injectable()
export class AvailabilityManagementService {
  constructor(private readonly database: DatabaseService) {}

  async replaceWindows(
    spaceId: string,
    owner: AuthenticatedUser,
    input: ReplaceAvailabilityDto,
  ) {
    for (const window of input.windows) {
      if (window.startLocal >= window.endLocal) {
        throw new BadRequestException('Each availability window must end after it starts');
      }
    }

    const ownerCondition = owner.role === UserRole.ADMIN ? 'true' : 'owner_id = $2';
    const ownerValues = owner.role === UserRole.ADMIN ? [spaceId] : [spaceId, owner.sub];
    const space = await this.database.query(
      `SELECT id FROM parking_spaces WHERE id = $1 AND ${ownerCondition}`,
      ownerValues,
    );

    if (!space.rowCount) {
      throw new NotFoundException('Parking space not found');
    }

    return this.database.transaction(async (client) => {
      await client.query('DELETE FROM availability_windows WHERE parking_space_id = $1', [
        spaceId,
      ]);

      for (const window of input.windows) {
        await client.query(
          `INSERT INTO availability_windows (parking_space_id, weekday, start_local, end_local)
           VALUES ($1, $2, $3, $4)`,
          [spaceId, window.weekday, window.startLocal, window.endLocal],
        );
      }

      const result = await client.query(
        `SELECT id, weekday, start_local::text AS "startLocal", end_local::text AS "endLocal"
         FROM availability_windows
         WHERE parking_space_id = $1
         ORDER BY weekday, start_local`,
        [spaceId],
      );

      return { spaceId, windows: result.rows };
    });
  }
}
