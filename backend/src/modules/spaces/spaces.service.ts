import { cityLabel, cityTerms } from './location.js';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { AuthenticatedUser, UserRole } from '../auth/auth.types.js';
import { CreateSpaceDto } from './dto/create-space.dto.js';
import { ListSpacesQueryDto } from './dto/list-spaces-query.dto.js';
import { UpdateSpaceDto } from './dto/update-space.dto.js';
import { ListingStatus, SpaceType } from './space.types.js';

interface SpaceRow {
  public_area?: string;
  vehicle_fit?: string;
  paused?: boolean;
  buffer_minutes?: number;
  photo?: string;
  stars?: number;
  review_count?: number;
  calendar_version?: number;

  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  space_type: SpaceType;
  status: ListingStatus;
  address_line1: string;
  city: string;
  postal_code: string;
  country_code: string;
  timezone: string;
  latitude: number;
  longitude: number;
  hourly_rate_minor: number;
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class SpacesService {
  constructor(private readonly database: DatabaseService) {}

  async create(owner: AuthenticatedUser, input: CreateSpaceDto) {
    const result = await this.database.query<SpaceRow>(
      `INSERT INTO parking_spaces (
         owner_id, name, description, space_type, address_line1, city,
         postal_code, country_code, timezone, location, hourly_rate_minor
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, upper($8), $9,
               ST_SetSRID(ST_MakePoint($10, $11), 4326)::geography, $12)
       RETURNING id, owner_id, name, description, space_type, status,
                 address_line1, city, postal_code, country_code, timezone,
                 ST_Y(location::geometry) AS latitude,
                 ST_X(location::geometry) AS longitude,
                 hourly_rate_minor, created_at, updated_at`,
      [
        owner.sub,
        input.name.trim(),
        input.description?.trim() || null,
        input.spaceType,
        input.addressLine1.trim(),
        cityLabel(input.city),
        input.postalCode.trim(),
        input.countryCode.trim(),
        input.timezone.trim(),
        input.longitude,
        input.latitude,
        input.hourlyRateMinor,
      ],
    );

    return this.toOwnerSpace(result.rows[0]);
  }

  async findPublishedById(id: string) {
    const result = await this.database.query<SpaceRow>(
      `${this.spaceSelect}
       WHERE id = $1 AND status = 'PUBLISHED' AND NOT paused`,
      [id],
    );
    const space = result.rows[0];
    if (!space) {
      throw new NotFoundException('Published parking space not found');
    }

    return this.card(space);
  }

  async listPublished(query: ListSpacesQueryDto) {
    const result = await this.database.query<SpaceRow>(
      `${this.spaceSelect}
       WHERE status = 'PUBLISHED' AND NOT paused
         AND ($1::text = '' OR lower(trim(city)) = ANY($3::text[])
           OR strpos(lower(city), $1) > 0
           OR strpos(lower(public_area), $1) > 0
           OR strpos(lower(name), $1) > 0
           OR postal_code = $1)
         AND ($2::space_type IS NULL OR space_type = $2::space_type)
       ORDER BY created_at DESC
       LIMIT 50`,
      [
        query.city?.trim().toLowerCase() ?? '',
        query.spaceType ?? null,
        cityTerms(query.city),
      ],
    );

    return result.rows.map((space) => this.card(space));
  }

  async findOwned(owner: AuthenticatedUser) {
    const result = await this.database.query<SpaceRow>(
      `${this.spaceSelect}
       WHERE owner_id = $1
       ORDER BY created_at DESC`,
      [owner.sub],
    );

    return result.rows.map((space) => this.toOwnerSpace(space));
  }

  async update(id: string, owner: AuthenticatedUser, input: UpdateSpaceDto) {
    const result = await this.database.query<SpaceRow>(
      `${this.spaceSelect}
       WHERE id = $1 AND ${this.ownerPredicate(owner)}`,
      this.ownerParams(id, owner),
    );
    const existing = result.rows[0];
    if (!existing) {
      throw new NotFoundException('Parking space not found');
    }

    const updated = await this.database.query<SpaceRow>(
      `UPDATE parking_spaces
       SET name = $2,
           description = $3,
           space_type = $4,
           address_line1 = $5,
           city = $6,
           postal_code = $7,
           country_code = upper($8),
           timezone = $9,
           location = ST_SetSRID(ST_MakePoint($10, $11), 4326)::geography,
           hourly_rate_minor = $12,
           updated_at = now()
       WHERE id = $1
       RETURNING id, owner_id, name, description, space_type, status,
                 address_line1, city, postal_code, country_code, timezone,
                 ST_Y(location::geometry) AS latitude,
                 ST_X(location::geometry) AS longitude,
                 hourly_rate_minor, created_at, updated_at`,
      [
        id,
        input.name?.trim() ?? existing.name,
        input.description === undefined
          ? existing.description
          : input.description.trim() || null,
        input.spaceType ?? existing.space_type,
        input.addressLine1?.trim() ?? existing.address_line1,
        input.city ? cityLabel(input.city) : existing.city,
        input.postalCode?.trim() ?? existing.postal_code,
        input.countryCode?.trim() ?? existing.country_code,
        input.timezone?.trim() ?? existing.timezone,
        input.longitude ?? existing.longitude,
        input.latitude ?? existing.latitude,
        input.hourlyRateMinor ?? existing.hourly_rate_minor,
      ],
    );

    return this.toOwnerSpace(updated.rows[0]);
  }

  async publish(id: string, owner: AuthenticatedUser) {
    const result = await this.database.query<SpaceRow>(
      `UPDATE parking_spaces
       SET status = 'PUBLISHED', updated_at = now()
       WHERE id = $1
         AND status <> 'ARCHIVED'
         AND ${this.ownerPredicate(owner)}
       RETURNING id, owner_id, name, description, space_type, status,
                 address_line1, city, postal_code, country_code, timezone,
                 ST_Y(location::geometry) AS latitude,
                 ST_X(location::geometry) AS longitude,
                 hourly_rate_minor, created_at, updated_at`,
      this.ownerParams(id, owner),
    );
    const space = result.rows[0];
    if (!space) {
      throw new NotFoundException(
        'Parking space not found or cannot be published',
      );
    }

    return this.toOwnerSpace(space);
  }

  private readonly spaceSelect = `
    SELECT id, owner_id, name, description, space_type, status,
           address_line1, city, postal_code, country_code, timezone,
           ST_Y(location::geometry) AS latitude,
           ST_X(location::geometry) AS longitude,
           hourly_rate_minor, created_at, updated_at, public_area,vehicle_fit,buffer_minutes,paused,calendar_version,photo,
           (select round(avg(v.stars),1) from parking_visits v join reservations r on r.id=v.reservation_id where r.parking_space_id=parking_spaces.id) stars,
           (select count(v.stars) from parking_visits v join reservations r on r.id=v.reservation_id where r.parking_space_id=parking_spaces.id) review_count
    FROM parking_spaces`;

  private ownerPredicate(owner: AuthenticatedUser) {
    return owner.role === UserRole.ADMIN ? 'true' : 'owner_id = $2';
  }

  private ownerParams(id: string, owner: AuthenticatedUser) {
    return owner.role === UserRole.ADMIN ? [id] : [id, owner.sub];
  }

  private card(space: SpaceRow) {
    // Only a coarse grid cell leaves the server before booking.
    return {
      id: space.id,
      name: space.name,
      spaceType: space.space_type,
      status: space.status,
      city: cityLabel(space.city),
      area: {
        lat: Math.round(space.latitude * 100) / 100,
        lng: Math.round(space.longitude * 100) / 100,
      },
      publicArea: space.public_area,
      vehicleFit: space.vehicle_fit,
      bufferMinutes: space.buffer_minutes,
      photo: space.photo,
      rating: space.stars ? Number(space.stars) : null,
      reviewCount: Number(space.review_count),
      hourlyRateMinor: space.hourly_rate_minor,
    };
  }

  async reviews(id: string) {
    const result = await this.database.query(
      `SELECT v.stars,v.review FROM parking_visits v JOIN reservations r ON r.id=v.reservation_id
    JOIN parking_spaces s ON s.id=r.parking_space_id WHERE s.id=$1 AND s.status='PUBLISHED' AND NOT s.paused AND v.stars IS NOT NULL
    ORDER BY v.departed_at DESC LIMIT 20`,
      [id],
    );
    return result.rows;
  }

  private toOwnerSpace(space: SpaceRow) {
    if (!space) {
      throw new ConflictException('Space could not be created');
    }

    return {
      ownerId: space.owner_id,
      ...this.card(space),
      paused: space.paused,
      calendarVersion: space.calendar_version,
      name: space.name,
      description: space.description,
      spaceType: space.space_type,
      status: space.status,
      addressLine1: space.address_line1,
      city: cityLabel(space.city),
      postalCode: space.postal_code,
      countryCode: space.country_code,
      timezone: space.timezone,
      latitude: Number(space.latitude),
      longitude: Number(space.longitude),
      hourlyRateMinor: space.hourly_rate_minor,
      createdAt: space.created_at,
      updatedAt: space.updated_at,
    };
  }
}
