// RF-44: salva o rascunho a cada alteração (após uma pausa curta) e, no máximo, a cada 30 s enquanto houver alteração pendente.
import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup } from '@angular/forms';
import { debounceTime, interval, tap } from 'rxjs';
import { AtendimentoClinico, Secao } from '../../core/models/atendimento.models';
import { AtendimentoStore } from './atendimento.store';

/**
 * Prepara o salvamento automático de uma seção. `parcial` monta o pedaço do atendimento a gravar (ou `null` para esperar).
 * Devolve uma função: chame-a com cada formulário novo da seção (a cada montagem). Só salva se a seção ainda pode ser
 * editada e o formulário tem alteração não salva (`dirty`).
 */
export function criarAutosave(store: AtendimentoStore, secao: Secao, formAtual: () => FormGroup | null, parcial: () => Partial<AtendimentoClinico> | null, destroyRef: DestroyRef): (f: FormGroup) => void {
  let pendente = false;
  const salvar = () => {
    const f = formAtual();
    if (!pendente || !f?.dirty || !store.podeEditar(secao)) return;
    const p = parcial();
    if (!p) return;
    pendente = false;
    store.salvarRascunho(p).subscribe();
  };
  interval(30_000).pipe(takeUntilDestroyed(destroyRef)).subscribe(salvar);
  return (f: FormGroup) => { f.valueChanges.pipe(tap(() => { pendente = true; }), debounceTime(2500), takeUntilDestroyed(destroyRef)).subscribe(salvar); };
}
