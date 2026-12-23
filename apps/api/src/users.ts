import { Controller, Get, Query } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AdminOnly } from './auth';
import { User } from './entities';
import { PageQuery, skipTake, toPage } from './pagination';

@Controller('users')
@AdminOnly()
export class UsersController {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  @Get()
  async list(@Query() query: PageQuery) {
    const found = await this.users.findAndCount({ order: { id: 'DESC' }, ...skipTake(query) });
    return toPage(found, query);
  }
}
