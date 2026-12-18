import { Pipe, PipeTransform } from '@angular/core';
import { mascara } from '../../core/util/mascaras';

/** `{{ r.telefone | telefone }}` → (43) 99812-4410 */
@Pipe({ name: 'telefone' })
export class TelefonePipe implements PipeTransform { transform(v: unknown): string { return mascara.telefone(v); } }

/** `{{ r.cpf | cpf }}` → 123.456.789-09 */
@Pipe({ name: 'cpf' })
export class CpfPipe implements PipeTransform { transform(v: unknown): string { return mascara.cpf(v); } }

/** `{{ r.cnpj | cnpj }}` → 11.222.333/0001-81 */
@Pipe({ name: 'cnpj' })
export class CnpjPipe implements PipeTransform { transform(v: unknown): string { return mascara.cnpj(v); } }
