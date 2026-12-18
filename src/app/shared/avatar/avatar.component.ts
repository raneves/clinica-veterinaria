import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap } from 'rxjs';
import { ArquivoService } from '../../core/api/arquivo.service';

export type TipoAvatar = 'pessoa' | 'animal' | 'logo';

const PADRAO: Record<TipoAvatar, string> = {
  pessoa: 'img/foto-padrao-pessoa.svg',
  animal: 'img/foto-padrao-animal.svg',
  logo: 'img/logo-padrao.svg',
};

/** Foto de pessoa ou paciente (ou logomarca). Sem foto, mostra a imagem padrão do tipo. */
@Component({
  selector: 'app-avatar',
  templateUrl: './avatar.component.html',
  styleUrl: './avatar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvatarComponent {
  readonly fotoId = input<string | null | undefined>(null);
  readonly tipo = input<TipoAvatar>('pessoa');
  readonly tamanho = input(40);
  /** Nome da pessoa ou do animal, para o texto alternativo. */
  readonly nome = input('');

  private readonly arquivos = inject(ArquivoService);
  protected readonly url = toSignal(toObservable(this.fotoId).pipe(switchMap(id => (id ? this.arquivos.url(id) : of(null)))), { initialValue: null });
  protected readonly padrao = computed(() => PADRAO[this.tipo()]);
  protected readonly descricao = computed(() => {
    const quem = this.nome() ? ` de ${this.nome()}` : '';
    if (this.tipo() === 'logo') return `Logomarca${quem}`;
    return this.url() ? `Foto${quem}` : `Sem foto${quem}`;
  });
}
