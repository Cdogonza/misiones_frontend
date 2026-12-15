import { Component, ElementRef, HostListener, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { DataService } from '../../../core/services/data.service';
import { InformesTecnicosService } from '../../../core/services/informes-tecnicos.service';
import { PresupuestosService } from '../../../core/services/presupuestos.service';
import { PdfService } from '../../../core/services/pdf.service';
import { Unidad } from '../../../core/models/data.model';
import { InformeTecnico } from '../../../core/models/informe-tecnico.model';
import { Presupuesto } from '../../../core/models/presupuesto.model';
import { UserProfile } from '../../../core/models/user.model';

@Component({
    selector: 'app-informe-tecnico-form',
    standalone: true,
    imports: [CommonModule, FormsModule],
    templateUrl: './informe-tecnico-form.component.html',
    styleUrl: './informe-tecnico-form.component.scss'
})
export class InformeTecnicoFormComponent implements OnInit {
    profile: UserProfile = { idusuario: 0, username: '', email: '' };
    salaName = '';
    returnUrl = '/mantenimiento';
    informeId: number | null = null;
    isEditing = false;

    loading = false;
    saving = false;
    errorMessage = '';

    // Presupuestos vinculados y control de cambios sin guardar
    linkedPresupuestos: Presupuesto[] = [];
    loadingPresupuestos = false;
    private lastSavedSnapshot = '';

    // Autocompletado de unidades
    @ViewChild('unidadBox') unidadBox?: ElementRef<HTMLElement>;
    unidades: Unidad[] = [];
    loadingUnidades = false;
    unidadSearchText = '';
    selectedUnidad: Unidad | null = null;
    showUnidadDropdown = false;

    // Modelo del formulario
    formModel: InformeTecnico = {
        sala: '',
        fecha: this.getTodayISO(),
        id_unidad: null,
        unidad_texto: '',
        objetivo: '',
        desarrollo: '',
        tecnico_responsable: '',
        conclusiones: ''
    };

    private readonly salaRouteMap: { [key: string]: string } = {
        'sala i': '/mantenimiento/sala-i',
        'sala ii': '/mantenimiento/sala-ii',
        'sala iii': '/mantenimiento/sala-iii',
        'sala iv': '/mantenimiento/sala-iv',
        'sala v telef.': '/mantenimiento/sala-v-telef',
        'sala v infca.': '/mantenimiento/sala-v-infca'
    };

    constructor(
        public auth: AuthService,
        private dataService: DataService,
        private informesService: InformesTecnicosService,
        private presupuestosService: PresupuestosService,
        private pdfService: PdfService,
        private route: ActivatedRoute,
        private router: Router
    ) { }

    ngOnInit(): void {
        const queryParams = this.route.snapshot.queryParamMap;
        const idParam = this.route.snapshot.paramMap.get('id');

        this.salaName = queryParams.get('sala') || '';
        this.returnUrl = queryParams.get('returnUrl') || this.resolveSalaRoute(this.salaName);

        if (idParam && idParam !== 'nuevo') {
            const parsedId = Number(idParam);
            if (!isNaN(parsedId) && parsedId > 0) {
                this.informeId = parsedId;
                this.isEditing = true;
            }
        }

        if (this.salaName) {
            this.formModel.sala = this.salaName;
        }

        this.loadProfile();
        this.loadUnidades();

        if (this.isEditing && this.informeId) {
            this.loadInforme(this.informeId);
        }
    }

    private getTodayISO(): string {
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    private resolveSalaRoute(sala: string): string {
        if (!sala) return '/mantenimiento';
        return this.salaRouteMap[sala.trim().toLowerCase()] || '/mantenimiento';
    }

    private loadProfile(): void {
        this.auth.getProfile().subscribe({
            next: (data) => {
                this.profile = data;
                if (!this.salaName && data.oficina) {
                    this.salaName = data.oficina;
                    this.formModel.sala = data.oficina;
                    this.returnUrl = this.resolveSalaRoute(data.oficina);
                }
                this.validateAccess(data.oficina);
            },
            error: () => {
                this.router.navigate(['/login']);
            }
        });
    }

    private validateAccess(oficina?: string): void {
        if (!oficina) {
            this.router.navigate(['/dashboard']);
            return;
        }
        const isSuperAdmin = this.auth.isSuperAdmin();
        const isJefatura = this.auth.isJefatura();
        const targetSala = (this.formModel.sala || this.salaName || '').trim().toLowerCase();
        const userOficina = oficina.trim().toLowerCase();

        if (targetSala && userOficina !== targetSala && !isJefatura && !isSuperAdmin) {
            alert(`Acceso denegado: Este informe pertenece a ${this.formModel.sala || this.salaName}.`);
            this.router.navigate(['/selector']);
        }
    }

    private loadUnidades(): void {
        this.loadingUnidades = true;
        this.dataService.getUnidades().subscribe({
            next: (data) => {
                this.unidades = Array.isArray(data) ? data : [];
                this.loadingUnidades = false;
                this.syncSelectedUnidadFromId();
            },
            error: () => {
                this.loadingUnidades = false;
                alert('Error al cargar el listado de unidades.');
            }
        });
    }

    private loadInforme(id: number): void {
        this.loading = true;
        this.errorMessage = '';
        this.informesService.getById(id).subscribe({
            next: (data) => {
                const parsedIdUnidad = data.id_unidad != null && Number(data.id_unidad) > 0
                    ? Number(data.id_unidad)
                    : null;
                const manualTexto = (data.unidad_texto || data.nombre_de_la_unidad || '').trim();

                this.formModel = {
                    ...data,
                    fecha: typeof data.fecha === 'string' ? data.fecha.split('T')[0] : this.getTodayISO(),
                    id_unidad: parsedIdUnidad,
                    unidad_texto: parsedIdUnidad ? null : manualTexto
                };
                if (data.sala) {
                    this.salaName = data.sala;
                    if (!this.route.snapshot.queryParamMap.get('returnUrl')) {
                        this.returnUrl = this.resolveSalaRoute(data.sala);
                    }
                }

                if (parsedIdUnidad) {
                    if (data.unidad || data.nombre_de_la_unidad) {
                        this.unidadSearchText = data.unidad && data.nombre_de_la_unidad
                            ? `${data.unidad} - ${data.nombre_de_la_unidad}`
                            : (data.nombre_de_la_unidad || data.unidad || '');
                    }
                    this.syncSelectedUnidadFromId();
                } else {
                    this.selectedUnidad = null;
                    this.unidadSearchText = manualTexto;
                }

                if (this.profile.oficina) {
                    this.validateAccess(this.profile.oficina);
                }
                this.markAsSaved();
                this.loadLinkedPresupuestos(id);
                this.loading = false;
            },
            error: (err) => {
                this.loading = false;
                this.errorMessage = err?.error?.message || 'No se pudo cargar el informe técnico.';
            }
        });
    }

    private syncSelectedUnidadFromId(): void {
        if (!this.formModel.id_unidad || this.unidades.length === 0) return;
        const found = this.unidades.find(u => Number(u.codigo_unidad) === Number(this.formModel.id_unidad));
        if (found) {
            this.selectedUnidad = found;
            this.unidadSearchText = this.formatUnidadLabel(found);
        }
    }

    // ── Buscador de Unidades ───────────────────────────────────────────────

    formatUnidadLabel(u: Unidad): string {
        return u.unidad ? `${u.unidad} - ${u.nombre_de_la_unidad}` : u.nombre_de_la_unidad;
    }

    get filteredUnidades(): Unidad[] {
        const search = (this.unidadSearchText || '').trim().toLowerCase();
        if (!search) return this.unidades;
        return this.unidades.filter(u =>
            (u.unidad?.toLowerCase().includes(search) || false) ||
            (u.nombre_de_la_unidad?.toLowerCase().includes(search) || false)
        );
    }

    onUnidadFocus(): void {
        this.showUnidadDropdown = true;
    }

    onUnidadInput(): void {
        this.showUnidadDropdown = true;
        if (!this.selectedUnidad || this.unidadSearchText !== this.formatUnidadLabel(this.selectedUnidad)) {
            this.selectedUnidad = null;
            this.formModel.id_unidad = null;
            this.formModel.unidad = null;
            this.formModel.nombre_de_la_unidad = null;
            this.formModel.unidad_texto = this.unidadSearchText.trim();
        }
    }

    onUnidadEnter(event: Event): void {
        event.preventDefault();
        if (!this.selectedUnidad) {
            this.formModel.id_unidad = null;
            this.formModel.unidad_texto = this.unidadSearchText.trim();
        }
        this.showUnidadDropdown = false;
    }

    useManualUnidad(): void {
        this.selectedUnidad = null;
        this.formModel.id_unidad = null;
        this.formModel.unidad = null;
        this.formModel.nombre_de_la_unidad = null;
        this.formModel.unidad_texto = this.unidadSearchText.trim();
        this.showUnidadDropdown = false;
    }

    selectUnidad(u: Unidad): void {
        this.selectedUnidad = u;
        this.formModel.id_unidad = Number(u.codigo_unidad);
        this.formModel.unidad_texto = null;
        this.formModel.unidad = u.unidad;
        this.formModel.nombre_de_la_unidad = u.nombre_de_la_unidad;
        this.unidadSearchText = this.formatUnidadLabel(u);
        this.showUnidadDropdown = false;
    }

    clearUnidad(): void {
        this.selectedUnidad = null;
        this.formModel.id_unidad = null;
        this.formModel.unidad_texto = '';
        this.formModel.unidad = '';
        this.formModel.nombre_de_la_unidad = '';
        this.unidadSearchText = '';
        this.showUnidadDropdown = true;
    }

    @HostListener('document:mousedown', ['$event'])
    onDocumentMouseDown(event: MouseEvent): void {
        if (!this.showUnidadDropdown) return;
        const container = this.unidadBox?.nativeElement;
        if (container && !container.contains(event.target as Node)) {
            this.showUnidadDropdown = false;
        }
    }

    // ── Validación, Guardado y PDF ─────────────────────────────────────────

    private validateForm(): boolean {
        if (!this.formModel.fecha) {
            alert('Por favor, indicá la fecha de confección.');
            return false;
        }

        const hasCatalogUnit = this.formModel.id_unidad != null && Number(this.formModel.id_unidad) > 0;
        const manualText = (this.unidadSearchText || this.formModel.unidad_texto || '').trim();

        if (!hasCatalogUnit && !manualText) {
            alert('Por favor, seleccioná una unidad o ingresá manualmente una unidad o lugar.');
            return false;
        }

        if (!hasCatalogUnit) {
            this.formModel.id_unidad = null;
            this.formModel.unidad_texto = manualText;
        } else {
            this.formModel.unidad_texto = null;
        }

        if (!this.formModel.objetivo || !this.formModel.objetivo.trim()) {
            alert('Por favor, ingresá el Objetivo del informe técnico.');
            return false;
        }
        if (!this.formModel.desarrollo || !this.formModel.desarrollo.trim()) {
            alert('Por favor, completá el Desarrollo del informe técnico.');
            return false;
        }
        if (!this.formModel.tecnico_responsable || !this.formModel.tecnico_responsable.trim()) {
            alert('Por favor, indicá el nombre del Técnico Responsable.');
            return false;
        }
        if (!this.formModel.conclusiones || !this.formModel.conclusiones.trim()) {
            alert('Por favor, completá las Conclusiones del informe técnico.');
            return false;
        }
        return true;
    }

    private buildPdfPayload(saved?: InformeTecnico): InformeTecnico {
        const hasCatalogUnit = !!(this.selectedUnidad || (this.formModel.id_unidad != null && Number(this.formModel.id_unidad) > 0));
        const manualText = (this.formModel.unidad_texto || this.unidadSearchText || '').trim();

        return {
            ...(saved || this.formModel),
            id_informe: saved?.id_informe ?? this.informeId ?? undefined,
            sala: this.formModel.sala || this.salaName,
            fecha: this.formModel.fecha,
            id_unidad: hasCatalogUnit ? Number(this.formModel.id_unidad) : null,
            unidad_texto: hasCatalogUnit ? null : (manualText || null),
            unidad: hasCatalogUnit ? (this.selectedUnidad?.unidad || this.formModel.unidad || '') : '',
            nombre_de_la_unidad: hasCatalogUnit
                ? (this.selectedUnidad?.nombre_de_la_unidad || this.formModel.nombre_de_la_unidad || this.unidadSearchText.trim())
                : manualText,
            objetivo: this.formModel.objetivo,
            desarrollo: this.formModel.desarrollo,
            tecnico_responsable: this.formModel.tecnico_responsable,
            conclusiones: this.formModel.conclusiones
        };
    }

    saveInforme(andPrintPdf: boolean = false): void {
        if (!this.validateForm()) return;

        this.formModel.sala = this.formModel.sala || this.salaName;
        this.saving = true;

        const request$ = this.isEditing && this.informeId
            ? this.informesService.update(this.informeId, this.formModel)
            : this.informesService.create(this.formModel);

        request$.subscribe({
            next: (saved) => {
                this.saving = false;
                if (saved?.id_informe) {
                    this.informeId = saved.id_informe;
                    this.isEditing = true;
                    this.formModel.id_informe = saved.id_informe;
                }
                this.markAsSaved();
                if (this.informeId) {
                    this.loadLinkedPresupuestos(this.informeId);
                }

                if (andPrintPdf) {
                    this.pdfService.generateInformeTecnicoIndependientePDF(this.buildPdfPayload(saved));
                    alert('Informe técnico guardado y PDF generado correctamente.');
                } else {
                    alert(this.isEditing ? 'Informe técnico guardado correctamente.' : 'Informe técnico creado correctamente.');
                }
            },
            error: (err) => {
                this.saving = false;
                alert('Error al guardar el informe técnico: ' + (err?.error?.message || 'Error de servidor'));
            }
        });
    }

    // ── Control de guardado y Presupuestos Vinculados ──────────────────────

    private getCurrentSnapshot(): string {
        return JSON.stringify({
            fecha: this.formModel.fecha || '',
            id_unidad: this.formModel.id_unidad ?? null,
            unidad_texto: this.formModel.id_unidad ? null : (this.unidadSearchText || this.formModel.unidad_texto || '').trim(),
            objetivo: (this.formModel.objetivo || '').trim(),
            desarrollo: this.formModel.desarrollo || '',
            tecnico_responsable: (this.formModel.tecnico_responsable || '').trim(),
            conclusiones: this.formModel.conclusiones || ''
        });
    }

    private markAsSaved(): void {
        this.lastSavedSnapshot = this.getCurrentSnapshot();
    }

    get hasUnsavedChanges(): boolean {
        if (!this.informeId) return true;
        return this.getCurrentSnapshot() !== this.lastSavedSnapshot;
    }

    loadLinkedPresupuestos(idInforme: number): void {
        this.loadingPresupuestos = true;
        this.presupuestosService.getByInforme(idInforme).subscribe({
            next: (data) => {
                this.linkedPresupuestos = Array.isArray(data) ? data : [];
                this.loadingPresupuestos = false;
            },
            error: () => {
                this.linkedPresupuestos = [];
                this.loadingPresupuestos = false;
            }
        });
    }

    goToGenerarPresupuesto(): void {
        if (!this.informeId || this.hasUnsavedChanges) {
            alert('Debés guardar los cambios del Informe Técnico antes de generar el presupuesto.');
            return;
        }

        const currentInformeRoute = `/mantenimiento/informe-tecnico/${this.informeId}`;
        this.router.navigate(['/mantenimiento/presupuesto/nuevo'], {
            queryParams: {
                sala: this.formModel.sala || this.salaName,
                id_informe: this.informeId,
                returnUrl: currentInformeRoute
            }
        });
    }

    goToVerPresupuesto(presupuesto: Presupuesto): void {
        if (!presupuesto.id_presupuesto) return;
        if (this.hasUnsavedChanges) {
            alert('Tenés cambios sin guardar en el Informe Técnico. Guardá los cambios antes de abrir el presupuesto.');
            return;
        }

        const currentInformeRoute = `/mantenimiento/informe-tecnico/${this.informeId}`;
        this.router.navigate(['/mantenimiento/presupuesto', presupuesto.id_presupuesto], {
            queryParams: {
                sala: this.formModel.sala || this.salaName,
                returnUrl: currentInformeRoute
            }
        });
    }

    printLinkedPresupuestoPdf(presupuesto: Presupuesto): void {
        if (!presupuesto.id_presupuesto) return;
        this.presupuestosService.getById(presupuesto.id_presupuesto).subscribe({
            next: (fullPresupuesto) => {
                this.pdfService.generatePresupuestoIndependientePDF(fullPresupuesto);
            },
            error: () => {
                alert('No se pudo cargar el detalle del presupuesto para imprimir.');
            }
        });
    }

    formatPresupuestoTotal(presupuesto: Presupuesto): string {
        const val = Number(presupuesto.total || 0).toLocaleString('es-UY', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
        return `${presupuesto.moneda || '$U'} ${val}`;
    }

    printPdfOnly(): void {
        if (!this.validateForm()) return;
        this.pdfService.generateInformeTecnicoIndependientePDF(this.buildPdfPayload());
    }

    goBack(): void {
        const target = this.returnUrl || this.resolveSalaRoute(this.salaName);
        this.router.navigate([target], { queryParams: { tab: 'informes' } });
    }

    onProfileClick(): void {
        this.router.navigate(['/dashboard/profile']);
    }

    logout(): void {
        this.auth.logout();
        this.router.navigate(['/login']);
    }
}
