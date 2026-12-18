// RNF-05 e RF-47: trilha de auditoria, só leitura. Quem fez, quando, o quê e os valores antes e depois.
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { catchError, combineLatest, debounceTime, of, startWith, switchMap } from 'rxjs';
import { RequisitosService } from '../../core/api/requisitos.service';
import { EventoAuditoria } from '../../core/models/requisitos.models';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';

@Component({
  selector: 'app-auditoria',
  imports: [DatePipe, FormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatPaginatorModule, MatProgressBarModule, PageHeaderComponent],
  templateUrl: './auditoria.component.html',
  styleUrl: './auditoria.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuditoriaComponent {
  private readonly req = inject(RequisitosService);
  protected readonly de = signal('');
  protected readonly ate = signal('');
  protected readonly usuario = signal('');
  protected readonly prontuario = signal('');
  protected readonly acao = signal('');
  protected readonly pagina = signal(1);

  protected readonly dados = toSignal(combineLatest([toObservable(this.de), toObservable(this.ate), toObservable(this.usuario), toObservable(this.prontuario), toObservable(this.acao), toObservable(this.pagina)]).pipe(
    debounceTime(300),
    switchMap(([de, ate, usuario, prontuario, acao, pagina]) => this.req.auditoria({ de, ate, usuario, prontuario, acao, pagina, limite: 50 }).pipe(catchError(() => of(null)), startWith(undefined))),
  ), { initialValue: undefined as { total: number; itens: EventoAuditoria[] } | null | undefined });

  protected mudarPagina(e: PageEvent): void { this.pagina.set(e.pageIndex + 1); }
  protected campos(e: EventoAuditoria): { nome: string; antes: string; depois: string }[] | null {
    if (!e.mudancas) return null;
    const txt = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
    const lista = Object.entries(e.mudancas).map(([nome, v]) => ({ nome, antes: txt(v.antes), depois: txt(v.depois) }));
    return lista.length ? lista : null;
  }
}
