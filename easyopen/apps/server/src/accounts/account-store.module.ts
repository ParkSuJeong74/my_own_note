import {Module} from '@nestjs/common';
import {AccountService} from './account.service.js';
import {JellyfinHostingService} from './jellyfin-hosting.service.js';
@Module({providers:[AccountService,JellyfinHostingService],exports:[AccountService,JellyfinHostingService]})
export class AccountStoreModule{}
