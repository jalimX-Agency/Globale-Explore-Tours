<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Product;
use App\Models\Quote;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Les prestations (8.1). Tout le monde les lit pour écrire un devis ; seuls les administrateurs les changent. */
class ProductController extends Controller
{
    private function adminsOnly(Request $request): void
    {
        abort_unless($request->user()->isAdmin(), 403, 'Réservé aux administrateurs.');
    }

    public function index()
    {
        return ['data' => Product::query()->get()->sortBy(fn (Product $p) => \Str::lower(\Str::ascii($p->name)))->values()->map(fn (Product $p) => self::shape($p))];
    }

    public function store(Request $request)
    {
        $this->adminsOnly($request);
        $data = $this->fields($request);
        if ($same = Product::named($data['name'])) {
            return self::duplicate($same);
        }

        return DB::transaction(function () use ($data) {
            $p = Product::create($data);
            ActivityLog::record('product.created', $p, null, ['name' => $p->name]);

            return response()->json(self::shape($p), 201);
        });
    }

    public function update(Request $request, Product $product)
    {
        $this->adminsOnly($request);
        $data = $this->fields($request);
        if ($same = Product::named($data['name'], $product->id)) {
            return self::duplicate($same);
        }
        $before = $product->only(array_keys($data));
        $product->update($data);
        if ($product->wasChanged()) {
            ActivityLog::record('product.updated', $product, $before, $data);
        }

        return self::shape($product);
    }

    /** `restore` défait une suppression ; si le nom a été repris entre-temps, celle-là reste supprimée. */
    public function bulk(Request $request)
    {
        $this->adminsOnly($request);
        $data = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:200'], 'ids.*' => ['integer'],
            'action' => ['required', Rule::in(['delete', 'restore'])],
        ]);

        return DB::transaction(function () use ($data) {
            [$done, $kept] = [0, []];
            $delete = $data['action'] === 'delete';
            foreach (($delete ? Product::query() : Product::onlyTrashed())->whereKey($data['ids'])->lockForUpdate()->get() as $p) {
                if (! $delete && Product::named($p->name)) {
                    $kept[] = $p->name;

                    continue;
                }
                $delete ? $p->delete() : $p->restore();
                ActivityLog::record($delete ? 'product.deleted' : 'product.restored', $p, ['name' => $p->name]);
                $done++;
            }

            return ['done' => $done, 'kept' => $kept];
        });
    }

    private function fields(Request $request): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'type' => ['required', Rule::in(Product::TYPES)],
            'destination' => ['nullable', 'string', 'max:255'],
            'price_cents' => ['nullable', 'integer', 'min:1', 'max:100000000'],
            'unit' => ['required', Rule::in(Product::UNITS)],
            'vat_rate' => ['required', Rule::in(Quote::VAT_RATES)],
        ], ['name.required' => 'Donnez un nom à la prestation.']);

        return ['name' => trim($data['name']), 'destination' => $data['destination'] ?? null, 'price_cents' => $data['price_cents'] ?? null] + $data;
    }

    private static function duplicate(Product $same)
    {
        return response()->json(['message' => 'Cette prestation existe déjà.', 'duplicate_id' => $same->id], 409);
    }

    private static function shape(Product $p): array
    {
        return $p->only(['id', 'name', 'type', 'destination', 'price_cents', 'unit', 'vat_rate']);
    }
}
