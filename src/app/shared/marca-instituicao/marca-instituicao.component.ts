import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Símbolo da instituição (o "U" da Unopar). Um único arquivo em `public/` alimenta o favicon (index.html),
 * a tela de login e o rodapé: para trocar a marca, basta substituir o arquivo.
 */
export const SIMBOLO_INSTITUICAO = {
  src: 'img/marca/unopar-simbolo.png',
  alt: 'Unopar',
} as const;

@Component({
  selector: 'app-marca-instituicao',
  templateUrl: './marca-instituicao.component.html',
  styleUrl: './marca-instituicao.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarcaInstituicaoComponent {
  /** Lado da área do símbolo, em px. */
  readonly tamanho = input(40);
  /** Texto alternativo. Use `''` quando o nome da instituição já aparece escrito ao lado. */
  readonly alt = input<string>(SIMBOLO_INSTITUICAO.alt);

  protected readonly src = SIMBOLO_INSTITUICAO.src;
}
