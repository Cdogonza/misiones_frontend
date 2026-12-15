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
import { MonedaPresupuesto, Presupuesto, PresupuestoItem } from '../../../core/models/presupuesto.model';
import { UserProfile } from '../../../core/models/user.model';

@Component({
    selector: 'app-presupuesto-form',
    standalone: true,
    imports: [CommonModule, FormsModule],
    templateUrl: './presupuesto-form.component.html',
    styleUrl: './presupuesto-form.component.scss'
})
export class PresupuestoFormComponent implements OnInit {
    profile: UserProfile = { idusuario: 0, username: '', email: '' };
    salaName = '';
    returnUrl = '/mantenimiento';
    presupuestoId: number | null = null;
    isEditing = false;

    loading = false;
    saving = false;
    errorMessage = '';

    // Autocompletado de unidades (con soporte manual)
    @ViewChild('unidadBox') unidadBox?: ElementRef<HTMLElement>;
    unidades: Unidad[] = [];
    loadingUnidades = false;
    unidadSearchText = '';
    selectedUnidad: Unidad | null = null;
    showUnidadDropdown = false;

    // Modelo principal del presupuesto
    formModel: Presupuesto = {
        id_informe: null,
        sala: '',
        fecha: this.getTodayISO(),
        id_unidad: null,
        unidad_texto: '',
        tecnico_responsable: '',
        descripcion: '',
        moneda: '$U',
        total: 0,
        observaciones: '',
        items: []
    };

    // Fila de alta rápida de elemento a cotizar
    newItem: PresupuestoItem = {
        descripcion: '',
        cantidad: 1,
        costo_unitario: 0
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

        const idInformeParam = queryParams.get('id_informe');
        if (idInformeParam) {
            const parsedInformeId = Number(idInformeParam);
            if (!isNaN(parsedInformeId) && parsedInformeId > 0) {
                this.formModel.id_informe = parsedInformeId;
            }
        }

        if (idParam && idParam !== 'nuevo') {
            const parsedId = Number(idParam);
            if (!isNaN(parsedId) && parsedId > 0) {
                this.presupuestoId = parsedId;
                this.isEditing = true;
            }
        }

        if (this.salaName) {
            this.formModel.sala = this.salaName;
        }

        this.loadProfile();
        this.loadUnidades();

        if (this.isEditing && this.presupuestoId) {
            this.loadPresupuesto(this.presupuestoId);
        } else if (this.formModel.id_informe) {
            this.preloadFromInforme(this.formModel.id_informe);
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
                    if (!this.route.snapshot.queryParamMap.get('returnUrl')) {
                        this.returnUrl = this.resolveSalaRoute(data.oficina);
                    }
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
            alert(`Acceso denegado: Este presupuesto pertenece a ${this.formModel.sala || this.salaName}.`);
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

    private preloadFromInforme(idInforme: number): void {
        this.loading = true;
        this.informesService.getById(idInforme).subscribe({
            next: (inf) => {
                const parsedIdUnidad = inf.id_unidad != null && Number(inf.id_unidad) > 0
                    ? Number(inf.id_unidad)
                    : null;
                const manualTexto = (inf.unidad_texto || inf.nombre_de_la_unidad || '').trim();

                this.formModel.id_informe = inf.id_informe ?? idInforme;
                this.formModel.sala = inf.sala || this.salaName;
                this.salaName = this.formModel.sala;
                this.formModel.id_unidad = parsedIdUnidad;
                this.formModel.unidad_texto = parsedIdUnidad ? null : manualTexto;
                this.formModel.unidad = parsedIdUnidad ? (inf.unidad || null) : null;
                this.formModel.nombre_de_la_unidad = parsedIdUnidad ? (inf.nombre_de_la_unidad || null) : manualTexto;
                this.formModel.tecnico_responsable = inf.tecnico_responsable || '';
                if (!this.formModel.descripcion && inf.objetivo) {
                    this.formModel.descripcion = inf.objetivo;
                }

                if (parsedIdUnidad) {
                    if (inf.unidad || inf.nombre_de_la_unidad) {
                        this.unidadSearchText = inf.unidad && inf.nombre_de_la_unidad
                            ? `${inf.unidad} - ${inf.nombre_de_la_unidad}`
                            : (inf.nombre_de_la_unidad || inf.unidad || '');
                    }
                    this.syncSelectedUnidadFromId();
                } else {
                    this.selectedUnidad = null;
                    this.unidadSearchText = manualTexto;
                }

                this.loading = false;
            },
            error: () => {
                this.loading = false;
            }
        });
    }

    private loadPresupuesto(id: number): void {
        this.loading = true;
        this.errorMessage = '';
        this.presupuestosService.getById(id).subscribe({
            next: (data) => {
                const parsedIdUnidad = data.id_unidad != null && Number(data.id_unidad) > 0
                    ? Number(data.id_unidad)
                    : null;
                const manualTexto = (data.unidad_texto || data.nombre_de_la_unidad || '').trim();

                this.formModel = {
                    ...data,
                    id_informe: data.id_informe != null && Number(data.id_informe) > 0 ? Number(data.id_informe) : null,
                    fecha: typeof data.fecha === 'string' ? data.fecha.split('T')[0] : this.getTodayISO(),
                    id_unidad: parsedIdUnidad,
                    unidad_texto: parsedIdUnidad ? null : manualTexto,
                    descripcion: data.descripcion || '',
                    moneda: data.moneda === 'U$S' ? 'U$S' : '$U',
                    observaciones: data.observaciones || '',
                    items: Array.isArray(data.items)
                        ? data.items.map(it => ({
                            id_item: it.id_item,
                            descripcion: it.descripcion || '',
                            cantidad: Number(it.cantidad) || 1,
                            costo_unitario: Number(it.costo_unitario) || 0
                        }))
                        : []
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
                this.loading = false;
            },
            error: (err) => {
                this.loading = false;
                this.errorMessage = err?.error?.message || 'No se pudo cargar el presupuesto.';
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

    // ── Buscador de Unidades (Catálogo o Manual) ───────────────────────────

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

    // ── Moneda y Elementos a Cotizar ───────────────────────────────────────

    setMoneda(moneda: MonedaPresupuesto): void {
        this.formModel.moneda = moneda;
    }

    addItem(): void {
        const desc = (this.newItem.descripcion || '').trim();
        const qty = Number(this.newItem.cantidad);
        const cost = Number(this.newItem.costo_unitario);

        if (!desc) {
            alert('Ingresá la descripción del elemento a cotizar.');
            return;
        }
        if (isNaN(qty) || qty <= 0) {
            alert('La cantidad debe ser mayor a 0.');
            return;
        }
        if (isNaN(cost) || cost < 0) {
            alert('El costo unitario debe ser un número válido mayor o igual a 0.');
            return;
        }

        this.formModel.items.push({
            descripcion: desc,
            cantidad: qty,
            costo_unitario: cost
        });

        this.newItem = {
            descripcion: '',
            cantidad: 1,
            costo_unitario: 0
        };
    }

    removeItem(index: number): void {
        this.formModel.items.splice(index, 1);
    }

    getItemSubtotal(item: PresupuestoItem): number {
        const qty = Number(item.cantidad) || 0;
        const cost = Number(item.costo_unitario) || 0;
        return Number((qty * cost).toFixed(2));
    }

    get presupuestoTotal(): number {
        return Number(
            this.formModel.items
                .reduce((acc, it) => acc + this.getItemSubtotal(it), 0)
                .toFixed(2)
        );
    }

    formatAmount(amount: number): string {
        return Number(amount || 0).toLocaleString('es-UY', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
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

        if (!this.formModel.tecnico_responsable || !this.formModel.tecnico_responsable.trim()) {
            alert('Por favor, indicá el nombre del Técnico Responsable.');
            return false;
        }

        if (!this.formModel.items || this.formModel.items.length === 0) {
            alert('Debés agregar al menos un elemento a cotizar en el presupuesto.');
            return false;
        }

        for (let i = 0; i < this.formModel.items.length; i++) {
            const it = this.formModel.items[i];
            if (!it.descripcion || !it.descripcion.trim()) {
                alert(`El elemento #${i + 1} no tiene descripción.`);
                return false;
            }
            if (!it.cantidad || Number(it.cantidad) <= 0) {
                alert(`El elemento "${it.descripcion}" debe tener una cantidad mayor a 0.`);
                return false;
            }
            if (it.costo_unitario == null || isNaN(Number(it.costo_unitario)) || Number(it.costo_unitario) < 0) {
                alert(`El elemento "${it.descripcion}" tiene un costo unitario inválido.`);
                return false;
            }
        }

        return true;
    }

    private buildPdfPayload(saved?: Presupuesto): Presupuesto {
        const hasCatalogUnit = !!(this.selectedUnidad || (this.formModel.id_unidad != null && Number(this.formModel.id_unidad) > 0));
        const manualText = (this.formModel.unidad_texto || this.unidadSearchText || '').trim();

        return {
            ...(saved || this.formModel),
            id_presupuesto: saved?.id_presupuesto ?? this.presupuestoId ?? undefined,
            id_informe: this.formModel.id_informe ?? null,
            sala: this.formModel.sala || this.salaName,
            fecha: this.formModel.fecha,
            id_unidad: hasCatalogUnit ? Number(this.formModel.id_unidad) : null,
            unidad_texto: hasCatalogUnit ? null : (manualText || null),
            unidad: hasCatalogUnit ? (this.selectedUnidad?.unidad || this.formModel.unidad || '') : '',
            nombre_de_la_unidad: hasCatalogUnit
                ? (this.selectedUnidad?.nombre_de_la_unidad || this.formModel.nombre_de_la_unidad || this.unidadSearchText.trim())
                : manualText,
            tecnico_responsable: this.formModel.tecnico_responsable,
            descripcion: (this.formModel.descripcion || '').trim() || null,
            moneda: this.formModel.moneda,
            total: this.presupuestoTotal,
            observaciones: (this.formModel.observaciones || '').trim() || null,
            items: this.formModel.items.map(it => ({
                ...it,
                subtotal: this.getItemSubtotal(it)
            }))
        };
    }

    savePresupuesto(andPrintPdf: boolean = false): void {
        if (!this.validateForm()) return;

        this.formModel.sala = this.formModel.sala || this.salaName;
        this.formModel.total = this.presupuestoTotal;
        this.saving = true;

        const request$ = this.isEditing && this.presupuestoId
            ? this.presupuestosService.update(this.presupuestoId, this.formModel)
            : this.presupuestosService.create(this.formModel);

        request$.subscribe({
            next: (saved) => {
                this.saving = false;
                if (saved?.id_presupuesto) {
                    this.presupuestoId = saved.id_presupuesto;
                    this.isEditing = true;
                    this.formModel.id_presupuesto = saved.id_presupuesto;
                }

                if (andPrintPdf) {
                    this.pdfService.generatePresupuestoIndependientePDF(this.buildPdfPayload(saved));
                    alert('Presupuesto guardado y PDF generado correctamente.');
                } else {
                    alert('Presupuesto guardado correctamente.');
                }
            },
            error: (err) => {
                this.saving = false;
                alert('Error al guardar el presupuesto: ' + (err?.error?.message || 'Error de servidor'));
            }
        });
    }

    printPdfOnly(): void {
        if (!this.validateForm()) return;
        this.pdfService.generatePresupuestoIndependientePDF(this.buildPdfPayload());
    }

    goToLinkedInforme(): void {
        if (!this.formModel.id_informe) return;
        this.router.navigate(['/mantenimiento/informe-tecnico', this.formModel.id_informe], {
            queryParams: {
                sala: this.salaName,
                returnUrl: this.resolveSalaRoute(this.salaName)
            }
        });
    }

    goBack(): void {
        const target = this.returnUrl || this.resolveSalaRoute(this.salaName);
        if (target.includes('/informe-tecnico/')) {
            this.router.navigate([target], {
                queryParams: {
                    sala: this.salaName,
                    returnUrl: this.resolveSalaRoute(this.salaName)
                }
            });
        } else {
            this.router.navigate([target], { queryParams: { tab: 'presupuestos' } });
        }
    }

    onProfileClick(): void {
        this.router.navigate(['/dashboard/profile']);
    }

    logout(): void {
        this.auth.logout();
        this.router.navigate(['/login']);
    }
}
