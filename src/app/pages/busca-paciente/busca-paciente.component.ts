// T03 · Busca de paciente (RF-03, RNF-03) — busca no servidor (GET /pacientes/busca) com debounce.
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { catchError, combineLatest, debounceTime, map, of, startWith, switchMap } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatListModule } from '@angular/material/list';
import { MatChipsModule } from '@angular/material/chips';
import { MatDividerModule } from '@angular/material/divider';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { BuscaPacienteService } from '../../core/api/busca-paciente.service';
import { Animal } from '../../core/models/clinica.models';
import { AnimalBusca, Escopo, ResultadoBusca } from '../../core/models/paciente.models';
import { descricaoAnimal, iconeAnimal } from '../../core/util/animal.util';
import { CpfPipe, TelefonePipe } from '../../shared/pipes/formato.pipes';
import { StatusBadgeComponent } from '../../shared/status-badge/status-badge.component';
import { semAcento } from '../../core/util/texto';

export interface Trecho { texto: string; destaque: boolean; }
interface Estado { carregando: boolean; erro: boolean; resultados: ResultadoBusca[]; }
const OCIOSO: Estado = { carregando: false, erro: false, resultados: [] };
const ABERTOS = ['Em andamento', 'Em revisão', 'Devolvido'];

@Component({
  selector: 'app-busca-paciente',
  imports: [
    DatePipe, RouterLink, MatCardModule, MatFormFieldModule, MatInputModule, MatIconModule, MatButtonModule,
    MatButtonToggleModule, MatListModule, MatChipsModule, MatDividerModule, MatProgressSpinnerModule, StatusBadgeComponent, CpfPipe, TelefonePipe, MatTooltipModule,
  ],
  templateUrl: './busca-paciente.component.html',
  styleUrl: './busca-paciente.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuscaPacienteComponent {
  private readonly service = inject(BuscaPacienteService);

  /** Termo inicial vindo da URL (`/pacientes?q=maria`). */
  readonly q = input<string>('');
  readonly termo = signal('');
  readonly escopo = signal<Escopo>('all');

  readonly recentes = toSignal(this.service.recentes().pipe(catchError(() => of<string[]>([]))), { initialValue: [] as string[] });

  readonly buscaAtiva = computed(() => this.termo().trim().length >= 2);

  private readonly estado = toSignal(
    combineLatest([toObservable(this.termo), toObservable(this.escopo)]).pipe(
      debounceTime(250),
      switchMap(([termo, escopo]) => {
        const t = termo.trim();
        if (t.length < 2) return of(OCIOSO);
        return this.service.buscar(t, escopo).pipe(
          map((resultados): Estado => ({ carregando: false, erro: false, resultados })),
          startWith<Estado>({ carregando: true, erro: false, resultados: [] }),
          catchError(() => of<Estado>({ carregando: false, erro: true, resultados: [] })),
        );
      }),
    ),
    { initialValue: OCIOSO },
  );

  readonly resultados = computed(() => this.estado().resultados);
  readonly carregando = computed(() => this.estado().carregando);
  readonly erro = computed(() => this.estado().erro);
  readonly totalAnimais = computed(() => new Set(this.resultados().flatMap(r => r.animais.map(a => a.id))).size);

  /** Um aviso por telefone repetido (RF-03), incluindo cadastros que não apareceram nos resultados. */
  readonly gruposDuplicados = computed(() => {
    const grupos = new Map<string, Set<string>>();
    for (const r of this.resultados().filter(x => x.duplicadoCom.length)) {
      const nomes = grupos.get(r.responsavel.telefone) ?? new Set<string>();
      nomes.add(r.responsavel.nome);
      r.duplicadoCom.forEach(d => nomes.add(d.nome));
      grupos.set(r.responsavel.telefone, nomes);
    }
    return [...grupos].map(([telefone, nomes]) => ({ telefone, nomes: [...nomes].join(' e ') }));
  });

  constructor() {
    // aplica o `q` da URL uma vez (o campo continua editável)
    toObservable(this.q).pipe(takeUntilDestroyed()).subscribe(v => { if (v && !this.termo()) this.termo.set(v); });
  }

  usarRecente(nome: string): void { this.termo.set(nome); }
  limpar(): void { this.termo.set(''); }
  primeiroNome(n: string): string { return n.split(' ')[0]; }

  descricao(a: Animal): string { return descricaoAnimal(a); }
  icone(a: Animal): string { return iconeAnimal(a); }
  /** Status do último atendimento quando ainda está aberto (em atendimento/revisão/devolvido). */
  statusAberto(a: AnimalBusca): string | null {
    const s = a.ultimoAtendimento?.status;
    return s && ABERTOS.includes(s) ? s : null;
  }

  /** Divide o texto em trechos para destacar o que foi buscado, ignorando acentos. */
  destacar(texto: string, aplicar = true): Trecho[] {
    const termo = this.termo().trim();
    const i = aplicar && termo ? semAcento(texto).indexOf(semAcento(termo)) : -1;
    if (i < 0) return [{ texto, destaque: false }];
    return [
      { texto: texto.slice(0, i), destaque: false },
      { texto: texto.slice(i, i + termo.length), destaque: true },
      { texto: texto.slice(i + termo.length), destaque: false },
    ];
  }

}
