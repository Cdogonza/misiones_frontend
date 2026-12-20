import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { DataService } from '../../core/services/data.service';
import { CartService } from '../../core/services/cart.service';
import { OrderEditService } from '../../core/services/order-edit.service';
import { PdfService } from '../../core/services/pdf.service';
import { UserProfile } from '../../core/models/user.model';
import { Componente, Unidad, CartItem, Equipo } from '../../core/models/data.model';

@Component({
  selector: 'app-deposito',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './deposito.component.html',
  styleUrl: './deposito.component.scss'
})
export class DepositoComponent implements OnInit {
  profile: UserProfile = { idusuario: 0, username: '', email: '' };
  loading = false;
  loadingRevista = false;
  
  // Datos
  components: Componente[] = [];
  depositoBaseUnit: Unidad | null = null;
  searchText = '';
  selectedEquipoFilter = '';
  selectedComponenteFilter = '';
  showTable = false;
  
  // Paginación
  currentPage = 1;
  pageSize = 10;

  // Vista Activa y Equipos
  activeView: 'componentes' | 'equipos' = 'componentes';
  equipos: Equipo[] = [];
  currentEquiposPage = 1;
  equiposPageSize = 10;

  // Carrito UI
  isCartModalOpen = false;
  selectedComponentForCart: Componente | null = null;
  cartQuantity = 1;
  quantityOptions: number[] = [];

  // Modo Edición
  editMode = false;

  // Gestión de Unidades
  showUnitsModal = false;
  allUnits: Unidad[] = [];
  unitSearchText = '';
  showUnitForm = false;
  isEditingUnit = false;
  currentUnit: Partial<Unidad> = {};

  constructor(
    public auth: AuthService,
    public dataService: DataService,
    public cartService: CartService,
    public orderEditService: OrderEditService,
    private pdfService: PdfService,
    private router: Router,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    this.auth.getProfile().subscribe({
      next: (data) => { 
        this.profile = data; 
        const oficina = data.oficina || '';
        const isSuperAdmin = this.auth.isSuperAdmin();
        const hasJefatura = this.auth.isJefatura();
        const isDeposito = oficina === 'Deposito Base';

        if (!isDeposito && !hasJefatura && !isSuperAdmin) {
          alert('Acceso denegado: Tu oficina no tiene permisos para acceder al Depósito.');
          this.router.navigate(['/selector']);
        }
      },
      error: () => { 
        console.error('Error al cargar perfil.'); 
        this.router.navigate(['/login']);
      }
    });
    
    this.initDepositoData();

    this.route.queryParams.subscribe(params => {
      this.editMode = params['editMode'] === 'true' && this.orderEditService.isActive;
      if (params['openUnits'] === 'true') {
        this.openUnitsModal();
      }
    });
  }

  // --- MÉTODOS DE UNIDADES ---
  openUnitsModal(): void {
    this.showUnitsModal = true;
    this.loadAllUnits();
  }

  closeUnitsModal(): void {
    this.showUnitsModal = false;
    this.showUnitForm = false;
  }

  loadAllUnits(): void {
    this.dataService.getUnidades().subscribe({
      next: (data) => this.allUnits = data,
      error: () => console.error('Error al cargar unidades')
    });
  }

  get filteredUnits(): Unidad[] {
    if (!this.unitSearchText) return this.allUnits;
    const search = this.unitSearchText.toLowerCase();
    return this.allUnits.filter(u => 
      u.unidad?.toLowerCase().includes(search) || 
      u.nombre_de_la_unidad?.toLowerCase().includes(search)
    );
  }

  onNuevaUnidad(): void {
    this.isEditingUnit = false;
    this.currentUnit = { unidad: '', nombre_de_la_unidad: '' };
    this.showUnitForm = true;
  }

  onEditUnit(u: Unidad): void {
    this.isEditingUnit = true;
    this.currentUnit = { ...u };
    this.showUnitForm = true;
  }

  onSaveUnit(): void {
    if (!this.currentUnit.unidad || !this.currentUnit.nombre_de_la_unidad) {
      alert('Por favor, completa los campos obligatorios.');
      return;
    }

    if (this.isEditingUnit && this.currentUnit.codigo_unidad) {
      this.dataService.updateUnidad(this.currentUnit.codigo_unidad, this.currentUnit).subscribe({
        next: () => {
          this.loadAllUnits();
          this.showUnitForm = false;
          alert('Unidad actualizada con éxito.');
        }
      });
    } else {
      this.dataService.createUnidad(this.currentUnit).subscribe({
        next: () => {
          this.loadAllUnits();
          this.showUnitForm = false;
          alert('Unidad creada con éxito.');
        }
      });
    }
  }

  onDeleteUnit(id: number): void {
    if (!confirm('¿Estás seguro de eliminar esta unidad?')) return;
    this.dataService.deleteUnidad(id).subscribe({
      next: () => {
        this.allUnits = this.allUnits.filter(u => u.codigo_unidad !== id);
        alert('Unidad eliminada.');
      },
      error: () => alert('Error al eliminar unidad. Asegúrese de que no tenga equipos asociados.')
    });
  }

  loadProfile(): void {
    this.auth.getProfile().subscribe({
      next: (data) => { this.profile = data; },
      error: () => { console.error('Error al cargar perfil.'); }
    });
  }

  initDepositoData(): void {
    this.loading = true;
    this.dataService.getUnidades().subscribe({
      next: (unidades) => {
        this.depositoBaseUnit = unidades.find(u => 
          u.unidad === 'DEPOSITO BASE'
        ) || null;

        if (this.depositoBaseUnit) {
          this.loadComponents();
        } else {
          this.loading = false;
          console.warn('No se encontró la unidad DEPOSITO BASE');
        }
      },
      error: () => this.loading = false
    });
  }

  loadComponents(): void {
    if (!this.depositoBaseUnit) return;
    this.loading = true;
    this.dataService.getComponentes().subscribe({
      next: (data) => {
        this.components = data.filter(c => c.codigo_unidad === this.depositoBaseUnit?.codigo_unidad);
        this.loading = false;
        this.showTable = true;
      },
      error: () => this.loading = false
    });
  }

  get availableEquipos(): string[] {
    const set = new Set<string>();
    for (const c of this.components) {
      if (c.equipo && c.equipo.trim()) {
        set.add(c.equipo.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }

  get availableComponentesForSelectedEquipo(): string[] {
    if (!this.selectedEquipoFilter) return [];
    const eqLower = this.selectedEquipoFilter.trim().toLowerCase();
    const set = new Set<string>();
    for (const c of this.components) {
      if (c.equipo?.trim().toLowerCase() === eqLower && c.componente && c.componente.trim()) {
        set.add(c.componente.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }

  getComponentCountForEquipo(equipoName: string): number {
    const eqLower = equipoName.trim().toLowerCase();
    return this.components.filter(c => c.equipo?.trim().toLowerCase() === eqLower).length;
  }

  getComponentCountInEquipo(compName: string): number {
    if (!this.selectedEquipoFilter) return 0;
    const eqLower = this.selectedEquipoFilter.trim().toLowerCase();
    const compLower = compName.trim().toLowerCase();
    return this.components.filter(c => 
      c.equipo?.trim().toLowerCase() === eqLower && 
      c.componente?.trim().toLowerCase() === compLower
    ).length;
  }

  get selectedEquipoStats(): { totalTipos: number; totalStock: number; totalDisponible: number } {
    if (!this.selectedEquipoFilter) {
      return { totalTipos: 0, totalStock: 0, totalDisponible: 0 };
    }
    const eqLower = this.selectedEquipoFilter.trim().toLowerCase();
    let items = this.components.filter(c => c.equipo?.trim().toLowerCase() === eqLower);
    
    if (this.selectedComponenteFilter) {
      const compLower = this.selectedComponenteFilter.trim().toLowerCase();
      items = items.filter(c => c.componente?.trim().toLowerCase() === compLower);
    }

    const totalTipos = new Set(items.map(c => c.componente?.trim().toLowerCase())).size;
    const totalStock = items.reduce((acc, c) => acc + (c.total || 0), 0);
    const totalDisponible = items.reduce((acc, c) => acc + this.getAvailableStock(c), 0);
    return { totalTipos, totalStock, totalDisponible };
  }

  onEquipoFilterChange(): void {
    this.selectedComponenteFilter = '';
    this.currentPage = 1;
  }

  selectEquipoFilter(equipoName: string | undefined): void {
    if (!equipoName || equipoName === '-') return;
    this.selectedEquipoFilter = equipoName.trim();
    this.selectedComponenteFilter = '';
    this.currentPage = 1;
  }

  clearEquipoFilter(): void {
    this.selectedEquipoFilter = '';
    this.selectedComponenteFilter = '';
    this.currentPage = 1;
  }

  onComponenteFilterChange(): void {
    this.currentPage = 1;
  }

  selectComponenteFilter(componenteName: string | undefined): void {
    if (!componenteName || componenteName === '-') return;
    this.selectedComponenteFilter = componenteName.trim();
    this.currentPage = 1;
  }

  clearComponenteFilter(): void {
    this.selectedComponenteFilter = '';
    this.currentPage = 1;
  }

  get filteredData(): Componente[] {
    let result = this.components;

    if (this.selectedEquipoFilter) {
      const eqLower = this.selectedEquipoFilter.trim().toLowerCase();
      result = result.filter(c => c.equipo?.trim().toLowerCase() === eqLower);
    }

    if (this.selectedComponenteFilter) {
      const compLower = this.selectedComponenteFilter.trim().toLowerCase();
      result = result.filter(c => c.componente?.trim().toLowerCase() === compLower);
    }

    if (!this.searchText) return result;
    const search = this.searchText.toLowerCase().trim();
    return result.filter(c =>
      c.componente?.toLowerCase().includes(search) ||
      c.serie?.toLowerCase().includes(search) ||
      c.equipo?.toLowerCase().includes(search) ||
      c.Nro_alta?.toLowerCase().includes(search) ||
      c.Nro_baja?.toLowerCase().includes(search) ||
      c.lugar?.toLowerCase().includes(search) ||
      c.ubicacion?.toLowerCase().includes(search) ||
      c.clasificacion?.toLowerCase().includes(search) ||
      c.observacion?.toLowerCase().includes(search)
    );
  }

  get totalPages(): number {
    const total = Math.ceil(this.filteredData.length / this.pageSize);
    return total > 0 ? total : 1;
  }

  get pages(): number[] {
    return Array.from({ length: this.totalPages }, (_, i) => i + 1);
  }

  get displayData(): Componente[] {
    const start = (this.currentPage - 1) * this.pageSize;
    return this.filteredData.slice(start, start + this.pageSize);
  }

  setPage(page: number): void {
    this.currentPage = page;
  }

  nextPage(): void {
    if (this.currentPage < this.totalPages) {
      this.currentPage++;
    }
  }

  prevPage(): void {
    if (this.currentPage > 1) {
      this.currentPage--;
    }
  }

  onSearch(): void {}

  onVerTodos(): void {
    this.searchText = '';
    this.selectedEquipoFilter = '';
    this.selectedComponenteFilter = '';
    this.currentPage = 1;
  }

  onNuevo(): void {
    this.router.navigate(['/dashboard/edit', 'componente', 0], { queryParams: { from: 'deposito' } });
  }

  onNuevoEquipo(): void {
    this.router.navigate(['/dashboard/edit', 'equipo', 0], { queryParams: { from: 'deposito' } });
  }

  onEdit(c: Componente): void {
    this.router.navigate(['/dashboard/edit', 'componente', c.codigo_componente], { queryParams: { from: 'deposito' } });
  }

  onDelete(id: number): void {
    if (!confirm('¿Estás seguro de que deseas eliminar este componente del depósito?')) return;
    this.loading = true;
    this.dataService.deleteComponente(id).subscribe({
      next: () => {
        this.components = this.components.filter(c => c.codigo_componente !== id);
        this.loading = false;
        alert('Componente eliminado con éxito.');
      },
      error: (err) => {
        this.loading = false;
        alert('Error al eliminar: ' + (err.error?.message || 'Error del servidor'));
      }
    });
  }

  // Lógica de Carrito
  openCartModal(c: Componente): void {
    const inCart = this.getQuantityInCart(c.codigo_componente);
    const stock = (c.total || 0) - inCart;
    
    if (stock <= 0) {
      alert('Has alcanzado el límite de stock disponible para este componente en tu pedido.');
      return;
    }
    this.selectedComponentForCart = c;
    this.cartQuantity = 1;
    this.quantityOptions = Array.from({ length: stock }, (_, i) => i + 1);
    this.isCartModalOpen = true;
  }

  closeCartModal(): void {
    this.isCartModalOpen = false;
    this.selectedComponentForCart = null;
    this.quantityOptions = [];
  }

  confirmAddToCart(): void {
    if (this.selectedComponentForCart && this.cartQuantity > 0) {
      const item: CartItem = {
        componentId: this.selectedComponentForCart.codigo_componente,
        nombre: this.selectedComponentForCart.componente,
        equipo: this.selectedComponentForCart.equipo || 'N/A',
        serie: this.selectedComponentForCart.serie || '-',
        cantidad: this.cartQuantity
      };

      if (this.editMode) {
        this.orderEditService.addItem(item);
        alert(`${item.nombre} añadido al pedido en edición.`);
      } else {
        this.cartService.addToCart(item);
      }
      
      this.closeCartModal();
    }
  }

  onVerPedido(): void {
    this.router.navigate(['/deposito/pedido']);
  }

  onProfileClick(): void {
    this.router.navigate(['/dashboard/profile']);
  }

  onGestionarPedidos(): void {
    this.router.navigate(['/deposito/gestion']);
  }

  onVerBorradores(): void {
    this.router.navigate(['/deposito/gestion'], { queryParams: { filter: 'borradores' } });
  }

  onVolverEdicion(): void {
    this.router.navigate(['/deposito/gestion']);
  }

  goToSelector(): void {
    this.router.navigate(['/selector']);
  }

  goToRepuestos(): void {
    this.router.navigate(['/repuestos']);
  }

  logout(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }

  getQuantityInCart(componentId: number): number {
    let qty = this.cartService.getQuantityById(componentId);
    
    // Si estamos en modo edición, también debemos considerar lo que ya está en el formulario de edición
    if (this.orderEditService.isActive) {
      qty += this.orderEditService.getQuantityById(componentId);
    }
    
    return qty;
  }

  getAvailableStock(c: Componente): number {
    return (c.total || 0) - this.getQuantityInCart(c.codigo_componente);
  }

  get totalCartItemsCount(): number {
    if (this.orderEditService.isActive) {
      return this.orderEditService.totalUniqueItems;
    }
    return this.cartService.totalUniqueItems;
  }

  switchView(view: 'componentes' | 'equipos'): void {
    this.activeView = view;
    this.searchText = '';
    this.selectedEquipoFilter = '';
    this.selectedComponenteFilter = '';
    this.currentPage = 1;
    this.currentEquiposPage = 1;
    if (view === 'equipos' && this.equipos.length === 0) {
      this.loadEquipos();
    }
  }

  loadEquipos(): void {
    this.loading = true;
    this.dataService.getEquipos().subscribe({
      next: (data) => {
        this.equipos = data;
        this.loading = false;
      },
      error: (err) => {
        console.error('Error al cargar equipos:', err);
        this.loading = false;
      }
    });
  }

  get filteredEquipos(): Equipo[] {
    if (!this.searchText) return this.equipos;
    const search = this.searchText.toLowerCase();
    return this.equipos.filter(e => e.equipo?.toLowerCase().includes(search));
  }

  get totalEquiposPages(): number {
    const total = Math.ceil(this.filteredEquipos.length / this.equiposPageSize);
    return total > 0 ? total : 1;
  }

  get equiposPages(): number[] {
    return Array.from({ length: this.totalEquiposPages }, (_, i) => i + 1);
  }

  get displayEquipos(): Equipo[] {
    const start = (this.currentEquiposPage - 1) * this.equiposPageSize;
    return this.filteredEquipos.slice(start, start + this.equiposPageSize);
  }

  setEquiposPage(page: number): void {
    this.currentEquiposPage = page;
  }

  prevEquiposPage(): void {
    if (this.currentEquiposPage > 1) {
      this.currentEquiposPage--;
    }
  }

  nextEquiposPage(): void {
    if (this.currentEquiposPage < this.totalEquiposPages) {
      this.currentEquiposPage++;
    }
  }

  onEditEquipo(e: Equipo): void {
    this.router.navigate(['/dashboard/edit', 'equipo', e.codigo_equipo], { queryParams: { from: 'deposito' } });
  }

  onDeleteEquipo(id: number): void {
    if (!confirm('¿Estás seguro de que deseas eliminar este equipo?')) return;
    this.loading = true;
    this.dataService.deleteEquipo(id).subscribe({
      next: () => {
        this.equipos = this.equipos.filter(e => e.codigo_equipo !== id);
        this.loading = false;
        alert('Equipo eliminado con éxito.');
      },
      error: (err) => {
        this.loading = false;
        alert('Error al eliminar: ' + (err.error?.message || 'Error de servidor'));
      }
    });
  }

  onDescargarRevista(): void {
    if (this.loadingRevista) return;
    this.loadingRevista = true;
    this.dataService.getRevistaDeposito().subscribe({
      next: (data) => {
        this.loadingRevista = false;
        this.pdfService.generateDepositoRevistaPDF(data || []);
      },
      error: (err) => {
        this.loadingRevista = false;
        alert('Error al generar la Revista de Depósito: ' + (err?.error?.message || 'Error de servidor'));
      }
    });
  }
}
