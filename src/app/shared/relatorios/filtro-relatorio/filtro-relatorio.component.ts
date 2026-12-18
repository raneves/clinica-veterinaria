// Filtros comuns dos relatórios (RF-32 a RF-38): clínica, período e, quando faz sentido, espécie.
import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { EspecieService } from '../../../core/api/especie.service';
import { AuthService } from '../../../core/auth/auth.service';
import { Especie } from '../../../core/models/clinica.models';
import { FiltroRelatorio } from '../../../core/models/relatorio.models';

/** Atalhos de período a partir de hoje. */
const PERIODOS = [
  { rotulo: 'Todo o período', dias: 0 },
  { rotulo: 'Últimos 30 dias', dias: 30 },
  { rotulo: 'Últimos 90 dias', dias: 90 },
  { rotulo: 'Últimos 12 meses', dias: 365 },
];

export const FILTRO_INICIAL: FiltroRelatorio = { clinicaId: '', de: '', ate: '', especieId: null };

@Component({
  selector: 'app-filtro-relatorio',
  imports: [MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule],
  templateUrl: './filtro-relatorio.component.html',
  styleUrl: './filtro-relatorio.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FiltroRelatorioComponent {
  /** Filtro atual (two-way: `[(filtro)]`). */
  readonly filtro = model<FiltroRelatorio>(FILTRO_INICIAL);
  readonly comEspecie = input(true);

  private readonly auth = inject(AuthService);
  protected readonly clinicas = computed(() => this.auth.clinicas());
  protected readonly especies = toSignal(inject(EspecieService).especies$.pipe(catchError(() => of([] as Especie[]))), { initialValue: [] as Especie[] });
  protected readonly periodos = PERIODOS;

  protected valor(ev: Event): string { return (ev.target as HTMLInputElement).value; }
  protected alterar(parcial: Partial<FiltroRelatorio>): void { this.filtro.update(f => ({ ...f, ...parcial })); }
  protected periodo(dias: number): void {
    if (!dias) { this.alterar({ de: '', ate: '' }); return; }
    const hoje = new Date();
    const de = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - dias);
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    this.alterar({ de: iso(de), ate: iso(hoje) });
  }
}
