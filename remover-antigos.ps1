# Remove os arquivos que mudaram de pasta (as novas cópias vêm no zip). Rode na raiz do projeto, ANTES de extrair o zip.
# Cada linha apaga só arquivos soltos daquela pasta: as subpastas novas não são afetadas.
Remove-Item 'src\app\core\acesso.*', 'src\app\core\atendimento.guards.*', 'src\app\core\auth.guard.*', 'src\app\core\auth.service.*', 'src\app\core\perfil.guard.*'
Remove-Item 'src\app\pages\agenda\item-agenda.dialog.*', 'src\app\pages\agenda\resposta-aviso.dialog.*'
Remove-Item 'src\app\pages\atendimento\abrir-atendimento.dialog.*', 'src\app\pages\atendimento\receituario.component.*', 'src\app\pages\atendimento\retorno-programado.component.*'
Remove-Item 'src\app\pages\atendimento\secoes\notas-secao.component.*', 'src\app\pages\atendimento\secoes\secao-anamnese.component.*', 'src\app\pages\atendimento\secoes\secao-consentimento.component.*', 'src\app\pages\atendimento\secoes\secao-exame.component.*', 'src\app\pages\atendimento\secoes\secao-exames-anexos.component.*', 'src\app\pages\atendimento\secoes\secao-peso.component.*', 'src\app\pages\atendimento\secoes\secao-prescricao.component.*', 'src\app\pages\atendimento\secoes\secao-procedimentos.component.*', 'src\app\pages\atendimento\secoes\secao-raciocinio.component.*', 'src\app\pages\atendimento\secoes\secao-retorno.component.*'
Remove-Item 'src\app\pages\atendimentos\quadro-atendimentos.component.*'
Remove-Item 'src\app\pages\ficha-animal\exames-abertos.component.*'
Remove-Item 'src\app\pages\pacientes\paciente-form.component.*', 'src\app\pages\pacientes\responsaveis-animal.component.*'
Remove-Item 'src\app\pages\responsaveis\empresa-detalhes-dialog.component.*', 'src\app\pages\responsaveis\responsavel-form.component.*'
Remove-Item 'src\app\pages\usuarios\usuario-form.component.*'
Remove-Item 'src\app\shared\anexos-exame.component.*', 'src\app\shared\avatar.component.*', 'src\app\shared\formato.pipes.*', 'src\app\shared\foto-campo.component.*', 'src\app\shared\lista-paginada.*', 'src\app\shared\page-header.component.*', 'src\app\shared\paginator-pt.*', 'src\app\shared\status-badge.component.*'
Remove-Item 'src\app\shared\dialogs\confirm-dialog.component.*', 'src\app\shared\dialogs\form-dialog.component.*', 'src\app\shared\dialogs\motivo-dialog.component.*'
Remove-Item 'src\app\shared\relatorios\barras.component.*', 'src\app\shared\relatorios\filtro-relatorio.component.*'

