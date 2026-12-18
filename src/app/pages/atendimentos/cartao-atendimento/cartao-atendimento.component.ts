// Cartão de um atendimento no quadro: número, situação, paciente e responsável (com detalhes ao passar o mouse
// ou focar a foto), data e atalho para abrir. Usado nas colunas da aba "Todos" e na grade de cada aba de situação.
import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CartaoAtendimento } from '../../../core/api/atendimento-lista.service';
import { TelefonePipe } from '../../../shared/pipes/formato.pipes';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';

@Component({
  selector: 'app-cartao-atendimento',
  imports: [DatePipe, DecimalPipe, RouterLink, MatButtonModule, MatIconModule, MatTooltipModule, TelefonePipe, AvatarComponent],
  templateUrl: './cartao-atendimento.component.html',
  styleUrl: './cartao-atendimento.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CartaoAtendimentoComponent {
  readonly cartao = input.required<CartaoAtendimento>();
  /** Nome da situação mostrado no selo ("Em avaliação", "Validado"...). */
  readonly situacao = input.required<string>();
}
