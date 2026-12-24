import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { AuthenticatedUser, UserRole } from '../auth/auth.types.js';
import { ReplaceAvailabilityDto } from './dto/replace-availability.dto.js';

@Injectable()
export class AvailabilityManagementService {
  constructor(private readonly database: DatabaseService) {}

  async calendar(id: string, actor: AuthenticatedUser) {
    const r = await this.database.query(
      `select calendar_version as version, partial_closures as partial,
 coalesce((select json_agg(json_build_object('start',start_at,'end',end_at) order by start_at) from reservations where parking_space_id=s.id and status in ('CONFIRMED','ACTIVE','HOLD') and (status<>'HOLD' or hold_expires_at>now()) and end_at>now()),'[]') as commitments, paused,buffer_minutes as "bufferMinutes", public_area as "publicArea",vehicle_fit as "vehicleFit",photo,
 coalesce((select json_agg(json_build_object('weekday',weekday,'startLocal',to_char(start_local,'HH24:MI'),'endLocal',to_char(end_local,'HH24:MI')) order by weekday,start_local) from availability_windows where parking_space_id=s.id),'[]') as windows,
 array(select exception_date::text from availability_exceptions where parking_space_id=s.id and not is_available and exception_date>=current_date-1 order by exception_date) as closed,
 (select count(*)::int from reservations where parking_space_id=s.id and status in ('CONFIRMED','ACTIVE','HOLD') and end_at>now()) as upcoming
 from parking_spaces s where s.id=$1 and s.owner_id=$2`,
      [id, actor.sub],
    );
    if (!r.rowCount) throw new NotFoundException('Space not found');
    return r.rows[0];
  }
  async replaceWindows(
    spaceId: string,
    owner: AuthenticatedUser,
    input: ReplaceAvailabilityDto,
  ) {
    if (
      input.partial?.some(
        (c) => !c.date || !c.start || !c.end || c.start >= c.end,
      )
    )
      throw new BadRequestException(
        'Each one-off closure must end after it starts.',
      );
    for (const window of input.windows) {
      if (window.startLocal >= window.endLocal) {
        throw new BadRequestException(
          'Each availability window must end after it starts',
        );
      }
    }

    if (
      input.windows.some((w, i) =>
        input.windows.some(
          (v, j) =>
            i !== j &&
            w.weekday === v.weekday &&
            w.startLocal < v.endLocal &&
            v.startLocal < w.endLocal,
        ),
      )
    )
      throw new BadRequestException(
        'Overlapping opening hours on the same day',
      );
    const ownerCondition =
      owner.role === UserRole.ADMIN ? 'true' : 'owner_id = $2';
    const ownerValues =
      owner.role === UserRole.ADMIN ? [spaceId] : [spaceId, owner.sub];
    const space = await this.database.query(
      `SELECT id FROM parking_spaces WHERE id = $1 AND ${ownerCondition}`,
      ownerValues,
    );

    if (!space.rowCount) {
      throw new NotFoundException('Parking space not found');
    }

    return this.database.transaction(async (client) => {
      const lock = await client.query(
        'SELECT calendar_version FROM parking_spaces WHERE id=$1 FOR UPDATE',
        [spaceId],
      );
      if (
        input.version != null &&
        lock.rows[0].calendar_version !== input.version
      )
        throw new ConflictException(
          'Calendar was edited. Reopen it to reload.',
        );
      if (input.closed) {
        await client.query(
          'DELETE FROM availability_exceptions WHERE parking_space_id=$1 AND NOT is_available AND exception_date>=current_date-1',
          [spaceId],
        );
        for (const date of new Set(input.closed)) {
          const conflict = await client.query(
            'select id from availability_exceptions where parking_space_id=$1 and exception_date=$2 and is_available',
            [spaceId, date],
          );
          if (conflict.rowCount)
            throw new ConflictException('This date already has special hours.');
          await client.query(
            'INSERT INTO availability_exceptions(parking_space_id,exception_date,is_available) VALUES($1,$2,false)',
            [spaceId, date],
          );
        }
      }
      await client.query(
        `UPDATE parking_spaces SET partial_closures=coalesce($7::jsonb,partial_closures),paused=coalesce($2,paused),buffer_minutes=coalesce($3,buffer_minutes),
        vehicle_fit=coalesce($4,vehicle_fit),public_area=coalesce($5,public_area), photo=nullif(coalesce($6,photo),''),
        calendar_version=calendar_version+1, updated_at=now() WHERE id=$1`,
        [
          spaceId,
          input.paused,
          input.bufferMinutes,
          input.vehicleFit,
          input.publicArea?.trim(),
          input.photo,
          input.partial ? JSON.stringify(input.partial) : null,
        ],
      );
      await client.query(
        'DELETE FROM availability_windows WHERE parking_space_id = $1',
        [spaceId],
      );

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
