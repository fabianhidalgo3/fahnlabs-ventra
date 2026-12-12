import { Controller, Get, Post } from '@nestjs/common';
import { WhatsappService } from './whatsapp.service';
import { Roles } from '../auth/auth.decorators';

/** La sesión de WhatsApp es una sola para todo el sistema: el QR de
 *  vinculación y el reinicio solo los ve el SUPERADMIN. */
@Roles('SUPERADMIN')
@Controller('whatsapp')
export class WhatsappController {
  constructor(private readonly service: WhatsappService) {}

  @Get('status')
  status() {
    return this.service.getStatus();
  }

  @Post('restart')
  restart() {
    return this.service.restart();
  }
}
