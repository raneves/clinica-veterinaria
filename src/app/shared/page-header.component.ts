import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

export interface MigalhaTrilha { rotulo: string; rota?: string; }

/** Trilha + título + subtítulo + ações (conteúdo projetado). */
@Component({
  selector: 'app-page-header',
  imports: [RouterLink],
  template: `
    @if (trilha().length) {
      <nav class="pv-breadcrumb" aria-label="Caminho">
        @for (m of trilha(); track m.rotulo; let last = $last) {
          @if (m.rota && !last) { <a [routerLink]="m.rota">{{ m.rotulo }}</a> › } @else { {{ m.rotulo }} }
        }
      </nav>
    }
    <div class="pv-page-header">
      <div>
        <h1>{{ titulo() }}</h1>
        @if (subtitulo()) { <p>{{ subtitulo() }}</p> }
      </div>
      <div class="pv-actions"><ng-content /></div>
    </div>
  `,
  styles: [':host { display: flex; flex-direction: column; gap: 8px; }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageHeaderComponent {
  readonly titulo = input.required<string>();
  readonly subtitulo = input<string>();
  readonly trilha = input<MigalhaTrilha[]>([]);
}
