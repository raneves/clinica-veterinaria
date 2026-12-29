// Lista de usuários do sistema (RF-40). Visível e utilizável apenas pelo perfil Administrador.
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, filter, of, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { UsuarioService } from '../../core/api/usuario.service';
import { Perfil } from '../../core/models/inicio.models';
import { UsuarioSistema } from '../../core/models/usuario.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { DialogosService } from '../../shared/dialogs/dialogos.service';
import { listaPaginada } from '../../shared/util/lista-paginada';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge/status-badge.component';

type FiltroSituacao = 'ativos' | 'bloqueados' | 'inativos' | 'todos';

@Component({
  selector: 'app-usuarios',
  imports: [
    DatePipe, RouterLink, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatPaginatorModule,
    MatProgressBarModule, MatSelectModule, MatSnackBarModule, MatTableModule, MatTooltipModule, PageHeaderComponent, StatusBadgeComponent,
    AvatarComponent,
  ],
  templateUrl: './usuarios.component.html',
  styleUrl: './usuarios.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsuariosComponent {
  private readonly service = inject(UsuarioService);
  private readonly dialogos = inject(DialogosService);
  private readonly snack = inject(MatSnackBar);

  readonly opcoes = toSignal(this.service.opcoes().pipe(catchError(() => of(null))));
  readonly situacao = signal<FiltroSituacao>('ativos');
  readonly perfil = signal<string>('');

  readonly lista = listaPaginada(c => this.service.listar({ ...c, filtros: this.filtros() }));
  readonly colunas = ['nome', 'perfis', 'crmv', 'situacao', 'acoes'];

  private filtros(): Record<string, string> {
    const f: Record<string, string> = {};
    if (this.situacao() === 'bloqueados') f['bloqueado'] = 'true';
    else if (this.situacao() !== 'todos') f['ativo'] = String(this.situacao() === 'ativos');
    if (this.perfil()) f['perfil'] = this.perfil();
    return f;
  }

  mudarFiltro(): void {
    this.lista.buscar(this.lista.termo()); // volta à página 1
    this.lista.recarregar();
  }

  rotuloPerfil(p: Perfil): string { return this.opcoes()?.perfis.find(x => x.valor === p)?.rotulo ?? p; }

  /** Perfis distintos do usuário (ele pode ter perfis diferentes em cada clínica). */
  perfisDe(u: UsuarioSistema): Perfil[] { return [...new Set(u.perfis.map(p => p.perfil))]; }
  clinicasDe(u: UsuarioSistema): number { return new Set(u.perfis.map(p => p.clinicaId)).size; }

  inativar(u: UsuarioSistema): void {
    this.dialogos.formulario({
      titulo: 'Inativar usuário',
      subtitulo: `${u.nome} deixa de acessar o sistema. O histórico é mantido e o usuário pode ser reativado depois.`,
      campos: [{ nome: 'motivo', rotulo: 'Motivo da inativação', tipo: 'area', obrigatorio: true, inteira: true }],
      confirmar: 'Inativar',
      salvar: v => this.service.desativar(u.id, String(v['motivo'])),
    }).pipe(filter(Boolean)).subscribe(() => { this.snack.open('Usuário inativado.', 'Fechar', { duration: 3000 }); this.lista.recarregar(); });
  }

  desbloquear(u: UsuarioSistema): void {
    this.dialogos.confirmar({ titulo: 'Desbloquear usuário', mensagem: `${u.nome} volta a poder entrar com a mesma senha. Se a pessoa esqueceu a senha, defina uma nova em Editar.`, confirmar: 'Desbloquear' }).pipe(
      filter(Boolean), switchMap(() => this.service.desbloquear(u.id)),
    ).subscribe({
      next: () => { this.snack.open('Usuário desbloqueado.', 'Fechar', { duration: 3000 }); this.lista.recarregar(); },
      error: e => this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 6000 }),
    });
  }

  reativar(u: UsuarioSistema): void {
    this.dialogos.confirmar({ titulo: 'Reativar usuário', mensagem: `${u.nome} volta a poder acessar o sistema com o mesmo login e senha.`, confirmar: 'Reativar' }).pipe(
      filter(Boolean), switchMap(() => this.service.reativar(u.id)),
    ).subscribe({
      next: () => { this.snack.open('Usuário reativado.', 'Fechar', { duration: 3000 }); this.lista.recarregar(); },
      error: e => this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 6000 }),
    });
  }
}
