// T02 · Início por perfil (RF-21, RF-28, RNF-15) — dados carregados da API (json-server) via InicioService.
// O perfil vem do usuário autenticado; com environment.modoDemo = true aparece o seletor "Ver a tela como".
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatTableModule } from '@angular/material/table';
import { MatListModule } from '@angular/material/list';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { environment } from '../../../environments/environment';
import { InicioService } from '../../core/api/inicio.service';
import { AuthService } from '../../core/auth/auth.service';
import { Barra, Indicador, InicioDados, Perfil, Situacao } from '../../core/models/inicio.models';
import { LinkCartao, podeAcessar } from '../../core/auth/acesso';
import { TelefonePipe } from '../../shared/pipes/formato.pipes';
import { statusArt } from '../../core/util/art.util';
import { StatusBadgeComponent } from '../../shared/status-badge/status-badge.component';

interface Estado { carregando: boolean; erro: boolean; dados: InicioDados | null; }
const CARREGANDO: Estado = { carregando: true, erro: false, dados: null };

/** Para onde leva cada cartão de indicador (id da coleção `indicadores`). Se a API mandar `rota`, ela vale. */
const LINK_INDICADOR: Record<number, LinkCartao> = {
  // recepção
  1: { rota: '/atendimentos' }, 2: { rota: '/atendimentos', params: { situacao: 'Em andamento' } }, 3: { rota: '/retornos' }, 4: { rota: '/retornos' },
  // aluno
  5: { rota: '/meus-atendimentos' }, 6: { rota: '/meus-atendimentos' }, 7: { rota: '/meus-atendimentos' }, 8: { rota: '/portfolio' },
  // professor
  9: { rota: '/revisao' }, 10: { rota: '/revisao' }, 11: { rota: '/atendimentos', params: { situacao: 'Validado' } },
  12: { rota: '/atendimentos', params: { situacao: 'Em andamento' } },
  // coordenação
  13: { rota: '/indicadores' }, 14: { rota: '/indicadores' }, 15: { rota: '/indicadores' }, 16: { rota: '/gestao-docente' },
  // pesquisador
  17: { rota: '/indicadores' }, 18: { rota: '/indicadores' }, 19: { rota: '/pesquisa' }, 20: { rota: '/indicadores' },
  // responsável técnico
  21: { rota: '/responsavel-tecnico' }, 22: { rota: '/responsavel-tecnico' }, 23: { rota: '/responsavel-tecnico' }, 24: { rota: '/responsavel-tecnico' },
  // administrador
  25: { rota: '/usuarios' }, 26: { rota: '/usuarios' }, 27: { rota: '/listas' }, 28: { rota: '/clinicas' },
};

@Component({
  selector: 'app-inicio',
  imports: [
    DatePipe, NgTemplateOutlet, RouterLink, MatCardModule, MatButtonModule, MatButtonToggleModule, MatIconModule,
    MatFormFieldModule, MatInputModule, MatTableModule, MatListModule, MatProgressBarModule, MatProgressSpinnerModule, StatusBadgeComponent, TelefonePipe, MatTooltipModule,
  ],
  templateUrl: './inicio.component.html',
  styleUrl: './inicio.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InicioComponent {
  private readonly service = inject(InicioService);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  readonly modoDemo = environment.modoDemo;
  readonly perfil = signal<Perfil>(this.auth.perfil() ?? 'recepcao');
  readonly hoje = new Date();
  readonly periodo = this.hoje.getHours() < 12 ? 'Bom dia' : this.hoje.getHours() < 18 ? 'Boa tarde' : 'Boa noite';

  readonly situacaoTexto: Record<Situacao | string, string> = {
    rasc: 'Em andamento', rev: 'Em revisão', dev: 'Devolvido', val: 'Validado', esp: 'Aguardando', late: 'Atrasado',
  };

  readonly estado = toSignal(
    toObservable(this.perfil).pipe(
      switchMap(p => this.service.carregar(p).pipe(
        map((dados): Estado => ({ carregando: false, erro: false, dados })),
        startWith(CARREGANDO),
        catchError(() => of<Estado>({ carregando: false, erro: true, dados: null })),
      )),
    ),
    { initialValue: CARREGANDO },
  );

  readonly colunasHoje = ['hora', 'animal', 'responsavel', 'tipo', 'situacao'];
  readonly colunasFila = ['animal', 'aluno', 'enviado', 'oQueRevisar', 'acoes'];
  readonly colunasAndamento = ['hora', 'animal', 'aluno', 'situacao'];
  readonly colunasDocentes = ['professor', 'pendentes', 'validadosMes', 'tempoMedio'];

  readonly statusArt = statusArt;

  /**
   * Link do cartão, ou null quando o usuário logado não pode abrir a tela de destino
   * (no modo demonstração ele pode estar vendo os cartões de outro perfil).
   */
  linkDe(i: Indicador): LinkCartao | null {
    const link = i.rota ? { rota: i.rota, params: i.params } : LINK_INDICADOR[i.id];
    return link && podeAcessar(this.auth.perfil(), link.rota) ? link : null;
  }

  /** No modo demonstração o usuário vê a tela de outro perfil: só mostra atalhos para telas que ele pode abrir. */
  pode(rota: string): boolean { return podeAcessar(this.auth.perfil(), rota); }

  percentual(b: Barra, lista: Barra[]): number { return (b.valor / Math.max(...lista.map(x => x.valor))) * 100; }
  buscar(termo: string): void { this.router.navigate(['/pacientes'], { queryParams: { q: termo.trim() || null } }); }
}
