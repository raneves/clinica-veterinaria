import { computed, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { PageEvent } from '@angular/material/paginator';
import { Observable, catchError, debounceTime, map, of, switchMap } from 'rxjs';
import { ConsultaLista, Pagina } from '../../core/api/crud.service';

export interface EstadoLista<T> { carregando: boolean; erro: boolean; itens: T[]; total: number; }

/**
 * Estado de uma lista com busca, paginação e recarga. Chame em um inicializador de campo (contexto de injeção).
 * Os itens anteriores continuam na tela enquanto a nova consulta carrega (sem piscar).
 */
export function listaPaginada<T>(consultar: (c: ConsultaLista) => Observable<Pagina<T>>, ordenarPor = 'nome') {
  const termo = signal('');
  const pagina = signal(1);
  const tamanho = signal(10);
  const recarga = signal(0);
  const estado = signal<EstadoLista<T>>({ carregando: true, erro: false, itens: [], total: 0 });

  const consulta = computed(() => ({ q: termo().trim(), pagina: pagina(), tamanho: tamanho(), recarga: recarga() }));

  toObservable(consulta).pipe(
    debounceTime(250),
    switchMap(c => {
      estado.update(e => ({ ...e, carregando: true, erro: false }));
      return consultar({ q: c.q || undefined, pagina: c.pagina, tamanho: c.tamanho, ordenarPor }).pipe(
        map((p: Pagina<T>): EstadoLista<T> => ({ carregando: false, erro: false, itens: p.itens, total: p.total })),
        catchError(() => of<EstadoLista<T>>({ carregando: false, erro: true, itens: [], total: 0 })),
      );
    }),
    takeUntilDestroyed(),
  ).subscribe(e => estado.set(e));

  return {
    termo: termo.asReadonly(), pagina: pagina.asReadonly(), tamanho: tamanho.asReadonly(), estado: estado.asReadonly(),
    buscar(valor: string): void { termo.set(valor); pagina.set(1); },
    irPara(e: PageEvent): void { pagina.set(e.pageIndex + 1); tamanho.set(e.pageSize); },
    recarregar(): void { recarga.update(n => n + 1); },
    /** Depois de excluir o último item de uma página, volta uma página. */
    aposExcluir(): void { if (estado().itens.length <= 1 && pagina() > 1) pagina.update(p => p - 1); else recarga.update(n => n + 1); },
  };
}
