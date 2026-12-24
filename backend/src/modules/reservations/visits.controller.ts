import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  IsUUID,
  IsIn,
  IsString,
  IsOptional,
  IsInt,
  Matches,
  Min,
  Max,
  MaxLength,
  IsBoolean,
} from 'class-validator';
import { randomInt, createHmac } from 'node:crypto';
import { DatabaseService } from '../../database/database.service.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';

class Action {
  @IsIn([
    'delegate',
    'revoke',
    'entry-code',
    'exit-code',
    'enter',
    'leave',
    'rate',
    'open',
    'reply',
    'close',
    'escalate',
  ])
  action!: string;
  @IsOptional() @Matches(/^[A-Z0-9]{5,14}$/) plate?: string;
  @IsOptional() @Matches(/^[0-9]{6}$/) code?: string;
  @IsOptional() @IsBoolean() checked?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(5) stars?: number;
  @IsOptional() @IsString() @MaxLength(600) text?: string;
  @IsOptional()
  @IsIn(['Access', 'Overstay', 'Damage', 'Payment', 'Other'])
  category?: string;
  @IsOptional() @IsUUID() delegate?: string;
  @IsOptional() @IsUUID() ticket?: string;
}
const stamp = (id: string, action: string, code: string) =>
  createHmac('sha256', process.env.JWT_SECRET || 'local-visit-secret')
    .update([id, action, code].join('/'))
    .digest('hex');
const denied = () => new NotFoundException('Booking not found');
const conflict = (message: string) => new ConflictException(message);

@Controller('visits')
@UseGuards(JwtAuthGuard)
export class VisitsController {
  constructor(private readonly db: DatabaseService) {}
  @Get('gate')
  @Header('Cache-Control', 'private, no-store')
  async gate(@Req() req: AuthenticatedRequest) {
    if (req.user.role !== 'HOST') throw denied();
    return (
      await this.db.query(
        `select r.id,s.name, r.start_at as start, r.end_at as "end", u.display_name as driver,v.plate, v.entered_at is not null as inside
       from parking_visits v join reservations r on r.id=v.reservation_id join parking_spaces s on s.id=r.parking_space_id join users u on u.id=r.driver_id
       where v.gate_delegate=$1 and exists(select 1 from users where id=$1 and account_status='ACTIVE' and role='HOST') and v.departed_at is null and r.status in ('CONFIRMED','ACTIVE')
       and r.start_at<=now() and now()<r.end_at+interval '2 hours' and (v.entered_at is not null or now()<r.end_at)
       order by r.start_at limit 50`,
        [req.user.sub],
      )
    ).rows;
  }

  @Get('alerts')
  @Header('Cache-Control', 'private, no-store')
  async alerts(@Req() req: AuthenticatedRequest) {
    return (
      await this.db.query(
        `
    select r.id,s.name,s.city,r.start_at as start,r.end_at as "end",
    case when v.entered_at is not null then 'late' else 'waiting' end as kind
    from reservations r join parking_spaces s on s.id=r.parking_space_id
    left join parking_visits v on v.reservation_id=r.id
    where (s.owner_id=$1 or r.driver_id=$1) and v.departed_at is null and
    ((v.entered_at is not null and now()>=r.end_at) or
    (v.entered_at is null and r.status in ('CONFIRMED','ACTIVE') and r.start_at<=now()+interval '15 minutes' and r.end_at>now()
     and exists(select 1 from reservations p join parking_visits t on p.id=t.reservation_id
      where p.parking_space_id=s.id and p.id<>r.id and p.start_at<r.start_at and t.entered_at is not null and
      ((t.departed_at is null and p.end_at<=now()) or t.departed_at+make_interval(mins=>s.buffer_minutes::int)>greatest(now(),r.start_at)))))
    order by r.start_at limit 50`,
        [req.user.sub],
      )
    ).rows;
  }

  @Get('queue')
  async queue(@Req() req: AuthenticatedRequest) {
    if (req.user.role !== 'ADMIN') throw denied();
    return (
      await this.db.query(
        'SELECT DISTINCT reservation_id FROM parking_cases WHERE escalated AND resolved_at IS NULL LIMIT 100',
      )
    ).rows;
  }
  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  async view(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const admin = req.user.role === 'ADMIN';
    const r = await this.db.query(
      `SELECT r.driver_id=$2 as driver,s.owner_id=$2 as host,
 s.city,s.address_line1 as address,s.description, ST_Y(s.location::geometry) lat, ST_X(s.location::geometry) lng,
 v.entered_at,v.departed_at,v.stars,v.plate,v.gate_delegate, r.status, r.start_at,r.end_at,now() as clock
 FROM reservations r JOIN parking_spaces s ON r.parking_space_id=s.id
 LEFT JOIN parking_visits v ON v.reservation_id=r.id WHERE r.id=$1 AND (r.driver_id=$2 OR s.owner_id=$2 OR $3)`,
      [id, req.user.sub, admin],
    );
    const x = r.rows[0];
    if (!x) throw denied();
    const active = ['CONFIRMED', 'ACTIVE'].includes(x.status);
    const access =
      active &&
      x.driver &&
      !x.departed_at &&
      (x.clock < x.end_at || x.entered_at);
    const tickets = await this.db.query(
      `SELECT c.id,category,escalated,resolved_at is not null as closed,opened_by=$2 as mine,
 (select json_agg(json_build_object('author',case when m.author_id=$2 then 'You' when u.role='ADMIN' then 'Support' when u.role='HOST' then 'Host' else 'Driver' end,'text',m.body,'time',m.sent_at) order by m.sent_at) from parking_messages m join users u on u.id=m.author_id where m.case_id=c.id) as messages
 FROM parking_cases c WHERE reservation_id=$1 and (not $3::boolean or escalated) ORDER BY created_at DESC`,
      [id, req.user.sub, admin],
    );
    return {
      tickets: tickets.rows,
      delegated:
        !!x.gate_delegate &&
        !x.departed_at &&
        active &&
        x.clock < new Date(x.end_at.getTime() + 7200000),
      delegate: x.host && !x.departed_at ? x.gate_delegate : null,
      arrival: access
        ? {
            city: x.city,
            address: x.address,
            notes: x.description,
            lat: x.lat,
            lng: x.lng,
          }
        : null,
      plate:
        (x.host || x.driver) && !x.departed_at && (active || x.entered_at)
          ? x.plate
          : null,
      entered: x.entered_at,
      departed: x.departed_at,
      stars: x.stars,
      overdue: !!x.entered_at && !x.departed_at && x.clock > x.end_at,
      canEnter:
        active && !x.entered_at && x.clock >= x.start_at && x.clock < x.end_at,
      canLeave: !!x.entered_at && !x.departed_at,
      canRate: x.driver && !!x.departed_at && !x.stars,
    };
  }
  @Post(':id')
  @Header('Cache-Control', 'private, no-store')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Action,
    @Req() req: AuthenticatedRequest,
  ) {
    const uid = req.user.sub,
      admin = req.user.role === 'ADMIN';
    const result = await this.db.transaction(async (client) => {
      const r = await client.query(
        `SELECT r.*,s.owner_id,now() as clock FROM reservations r JOIN parking_spaces s ON s.id=r.parking_space_id WHERE r.id=$1 AND (r.driver_id=$2 OR s.owner_id=$2 OR $3 OR exists(select 1 from parking_visits g where g.reservation_id=r.id and g.gate_delegate=$2 and exists(select 1 from users where id=$2 and account_status='ACTIVE' and role='HOST'))) FOR UPDATE OF r,s`,
        [id, uid, admin],
      );
      const row = r.rows[0];
      if (!row) throw denied();
      const driver = row.driver_id === uid,
        host = row.owner_id === uid;
      const { action, ticket, category } = body;
      const text = body.text?.trim();
      const guard = !host && !driver && !admin;
      if (
        guard &&
        (req.user.role !== 'HOST' || !['enter', 'leave'].includes(action))
      )
        throw denied();
      if (action === 'open') {
        if (!text || !category || admin)
          throw new BadRequestException(
            'Select a topic and describe the issue.',
          );
        const c = await client.query(
          'INSERT INTO parking_cases(reservation_id,opened_by,category) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id',
          [id, uid, category],
        );
        if (!c.rowCount)
          throw conflict('Reply to your current case before opening another.');
        await client.query(
          'INSERT INTO parking_messages(case_id,author_id,body) VALUES($1,$2,$3)',
          [c.rows[0].id, uid, text],
        );
        return {};
      }
      if (['reply', 'escalate', 'close'].includes(action)) {
        const c = await client.query(
          'SELECT * FROM parking_cases WHERE id=$1 AND reservation_id=$2 AND resolved_at IS NULL AND (NOT $3 OR escalated) FOR UPDATE',
          [ticket, id, admin],
        );
        if (!c.rowCount) throw denied();
        if (action === 'close') {
          if (!admin && c.rows[0].opened_by !== uid) throw denied();
          await client.query(
            'UPDATE parking_cases SET resolved_at=now() WHERE id=$1',
            [ticket],
          );
        } else if (action === 'escalate')
          await client.query(
            'UPDATE parking_cases SET escalated=true WHERE id=$1',
            [ticket],
          );
        else {
          if (!text) throw new BadRequestException('Write a reply.');
          await client.query(
            'INSERT INTO parking_messages(case_id,author_id,body) VALUES($1,$2,$3)',
            [ticket, uid, text],
          );
        }
        return {};
      }
      if (!driver && !host && !guard) throw denied();
      await client.query(
        'INSERT INTO parking_visits(reservation_id) VALUES($1) ON CONFLICT DO NOTHING',
        [id],
      );
      const v = (
        await client.query(
          'SELECT * FROM parking_visits WHERE reservation_id=$1 FOR UPDATE',
          [id],
        )
      ).rows[0];
      // Recheck the locked row so a concurrent revocation takes effect.
      if (
        guard &&
        (v.gate_delegate !== uid ||
          !['CONFIRMED', 'ACTIVE'].includes(row.status) ||
          row.clock < row.start_at ||
          row.clock.getTime() >= row.end_at.getTime() + 7200000)
      )
        throw denied();
      if (action === 'delegate' || action === 'revoke') {
        if (!host) throw denied();
        if (action === 'delegate') {
          if (
            !body.delegate ||
            body.delegate === uid ||
            v.departed_at ||
            !['CONFIRMED', 'ACTIVE'].includes(row.status) ||
            row.clock.getTime() >= row.end_at.getTime() + 7200000
          )
            throw conflict(
              'Choose another active host for a current or upcoming visit.',
            );
          const target = await client.query(
            "select id from users where id=$1 and role='HOST' and account_status='ACTIVE'",
            [body.delegate],
          );
          if (!target.rowCount)
            throw conflict('Check the attendant’s Host account ID.');
        }
        await client.query(
          'update parking_visits set gate_delegate=$2 where reservation_id=$1',
          [id, action === 'delegate' ? body.delegate : null],
        );
        return {};
      }
      if (action === 'rate') {
        if (
          !driver ||
          !v.departed_at ||
          v.stars ||
          !body.stars ||
          !text ||
          text.length > 320
        )
          throw conflict(
            'After verified departure, write one review of up to 320 characters.',
          );
        await client.query(
          'UPDATE parking_visits SET stars=$2,review=$3 WHERE reservation_id=$1',
          [id, body.stars, text],
        );
        return {};
      }
      const enter = action === 'entry-code' || action === 'enter';
      if (
        v.departed_at ||
        (enter
          ? v.entered_at ||
            !['CONFIRMED', 'ACTIVE'].includes(row.status) ||
            row.clock < row.start_at ||
            row.clock >= row.end_at
          : !v.entered_at)
      )
        throw conflict(
          'Entry is only available during your booked stay. Departure requires a checked-in car.',
        );
      const purpose = enter ? 'entry' : 'exit';
      if (action.endsWith('-code')) {
        if (!driver) throw denied();
        if (
          enter &&
          (!body.plate ||
            !/[A-Z]/.test(body.plate) ||
            !/[0-9]/.test(body.plate))
        )
          throw new BadRequestException(
            'Enter a registration with letters and numbers.',
          );
        if (
          v.code_until &&
          v.code_until.getTime() - row.clock.getTime() > 240000
        )
          throw conflict('Wait one minute before generating a replacement.');
        const code = String(randomInt(100000, 1000000));
        const saved = await client.query(
          `UPDATE parking_visits SET plate=coalesce($2,plate), code_hash=$3, code_until=now()+interval '5 minutes',attempts=0 WHERE reservation_id=$1 RETURNING code_until`,
          [id, enter ? body.plate : null, stamp(id, purpose, code)],
        );
        return { code, expires: saved.rows[0].code_until };
      }
      if (
        (!host && !guard) ||
        !body.checked ||
        !v.plate ||
        body.plate !== v.plate
      )
        throw conflict('The host must check the driver and vehicle in person.');
      if (!v.code_hash || v.attempts >= 5 || v.code_until <= row.clock)
        throw conflict('Ask the driver for a fresh code.');
      if (!body.code || v.code_hash !== stamp(id, purpose, body.code)) {
        await client.query(
          'UPDATE parking_visits SET attempts=attempts+1 WHERE reservation_id=$1',
          [id],
        );
        return { invalid: true };
      }
      if (enter) {
        const prior = await client.query(
          `select v.reservation_id from parking_visits v join reservations r on r.id=v.reservation_id where r.parking_space_id=$1 and r.id<>$2 and v.entered_at is not null and (v.departed_at is null or v.departed_at+(select make_interval(mins=>buffer_minutes::int) from parking_spaces where id=$1)>now())`,
          [row.parking_space_id, id],
        );
        if (prior.rowCount)
          throw conflict(
            'Previous vehicle or handover still pending. Contact the host.',
          );
      }
      await client.query(
        `UPDATE parking_visits SET ${enter ? 'entered_at' : 'departed_at'}=now(),code_hash=NULL,code_until=NULL,attempts=0,gate_delegate=case when $2 then gate_delegate else null end,plate=case when $2 then plate else null end WHERE reservation_id=$1`,
        [id, enter],
      );
      return {};
    });
    if ('invalid' in result)
      throw conflict(
        'Incorrect code. Five failed attempts require a replacement.',
      );
    return result;
  }
}
