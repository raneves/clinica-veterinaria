import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { catchError, filter, map, of } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { environment } from '../environments/environment';
import { AuthService, ConfigPublica } from './core/auth.service';
import { Perfil } from './core/models/inicio.models';

interface ItemMenu { rotulo: string; icone: string; rota: string; /** Se informado, só esses perfis veem o item. */ perfis?: Perfil[]; }

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatButtonModule, MatIconModule, MatMenuModule],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly nomeSistema = environment.appName;

  protected readonly menu: ItemMenu[] = [
    { rotulo: 'Início', icone: 'home', rota: '/inicio' },
    { rotulo: 'Buscar paciente', icone: 'search', rota: '/pacientes' },
    { rotulo: 'Pacientes', icone: 'pets', rota: '/animais' },
    { rotulo: 'Responsáveis', icone: 'groups', rota: '/responsaveis' },
    { rotulo: 'Ficha do animal', icone: 'assignment', rota: '/ficha-animal' },
    { rotulo: 'Responsável técnico', icone: 'workspace_premium', rota: '/responsavel-tecnico', perfis: ['rt', 'admin', 'coord'] },
    { rotulo: 'Usuários', icone: 'manage_accounts', rota: '/usuarios', perfis: ['admin'] },
  ];

  protected readonly itensMenu = computed(() => {
    const perfil = this.auth.perfil();
    return this.menu.filter(i => !i.perfis || (perfil && i.perfis.includes(perfil)));
  });

  /** Telas públicas (login e recuperação de senha) não mostram barra nem rodapé. */
  private readonly url = toSignal(this.router.events.pipe(filter(e => e instanceof NavigationEnd), map(() => this.router.url)), { initialValue: this.router.url });
  protected readonly paginaPublica = computed(() => /^\/(login|recuperar-senha|redefinir-senha)/.test(this.url()));

  protected readonly config = toSignal(this.auth.configPublica().pipe(catchError(() => of<ConfigPublica | null>(null))));
  protected readonly ano = new Date().getFullYear();

  protected readonly iniciais = computed(() => {
    const partes = (this.auth.usuario()?.nome ?? '').split(' ').filter(p => /^\p{L}/u.test(p) && !p.endsWith('.'));
    return ((partes[0]?.[0] ?? '') + (partes.length > 1 ? partes.at(-1)![0] : '')).toUpperCase();
  });

  private readonly doc = inject(DOCUMENT);

  constructor() {
    // o conteúdo rola dentro da área central; a cada troca de tela, volta ao topo
    this.router.events.pipe(filter(e => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.doc.querySelector('.conteudo')?.scrollTo({ top: 0 }));
  }

  sair(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
