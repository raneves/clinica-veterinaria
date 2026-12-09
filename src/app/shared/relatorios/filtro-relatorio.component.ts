// Filtros comuns dos relatórios (RF-32 a RF-38): clínica, período e, quando faz sentido, espécie.
import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { EspecieService } from '../../core/api/especie.service';
import { AuthService } from '../../core/auth.service';
import { Especie } from '../../core/models/clinica.models';
import { FiltroRelatorio } from '../../core/models/relatorio.models';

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
  template: `
    <div class="filtros" role="search" aria-label="Filtros do relatório">
      <mat-form-field subscriptSizing="dynamic" class="clinica">
        <mat-label>Clínica</mat-label>
        <mat-select [value]="filtro().clinicaId" (selectionChange)="alterar({ clinicaId: $event.value })">
          @if (clinicas().length > 1) { <mat-option value="">Todas as minhas clínicas</mat-option> }
          @for (c of clinicas(); track c.id) { <mat-option [value]="c.id">{{ c.nome }}</mat-option> }
        </mat-select>
      </mat-form-field>
      <mat-form-field subscriptSizing="dynamic" class="data">
        <mat-label>De</mat-label>
        <input matInput type="date" [value]="filtro().de" [max]="filtro().ate || null" (change)="alterar({ de: valor($event) })">
      </mat-form-field>
      <mat-form-field subscriptSizing="dynamic" class="data">
        <mat-label>Até</mat-label>
        <input matInput type="date" [value]="filtro().ate" [min]="filtro().de || null" (change)="alterar({ ate: valor($event) })">
      </mat-form-field>
      @if (comEspecie()) {
        <mat-form-field subscriptSizing="dynamic" class="especie">
          <mat-label>Espécie</mat-label>
          <mat-select [value]="filtro().especieId" (selectionChange)="alterar({ especieId: $event.value })">
            <mat-option [value]="null">Todas</mat-option>
            @for (e of especies(); track e.id) { <mat-option [value]="e.id">{{ e.nome }}</mat-option> }
          </mat-select>
        </mat-form-field>
      }
      <div class="atalhos">
        @for (p of periodos; track p.dias) { <button mat-button type="button" (click)="periodo(p.dias)">{{ p.rotulo }}</button> }
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .filtros { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
    .clinica { width: 260px; } .data { width: 170px; } .especie { width: 190px; }
    .atalhos { display: flex; flex-wrap: wrap; gap: 2px; button { --mat-button-text-container-height: 32px; font-size: 13px; } }
    @media (max-width: 600px) { .clinica, .data, .especie { width: 100%; } }
  `],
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
