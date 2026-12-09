import { HttpErrorResponse } from '@angular/common/http';

/** Converte um erro HTTP em texto para o usuário (usa a mensagem da API quando houver). */
export function mensagemDeErro(e: unknown, padrao = 'Não foi possível concluir a operação. Tente novamente.'): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return 'Sem conexão com a API. Verifique se ela está rodando.';
    const msg = (e.error as { message?: unknown } | null)?.message;
    if (typeof msg === 'string' && msg) return msg;
    if (e.status === 404) return 'Registro não encontrado.';
  }
  return padrao;
}

/** Como `mensagemDeErro`, mas também aceita `Error` com mensagem própria (ex.: validação de arquivo no navegador). */
export function mensagemDeFalha(e: unknown, padrao?: string): string {
  if (e instanceof Error && !(e instanceof HttpErrorResponse) && e.message) return e.message;
  return mensagemDeErro(e, padrao);
}
